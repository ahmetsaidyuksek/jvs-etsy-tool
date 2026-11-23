"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Combine,
  FolderOpen,
  ImageOff,
  Layers,
  Loader2,
  Paperclip,
  RotateCw,
  Scissors,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  completeFileAction,
  failFileAction,
  findDuplicateHashesAction,
  prepareAddDesignsAction,
  prepareUploadAction,
  retryFileAction,
} from "@/app/(dashboard)/tasarim-yukle/actions";
import { ToneControl } from "@/components/skus/tone-control";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { AutoToneBadge, ChecksSummary, FileChecks } from "@/components/uploads/checks/file-checks";
import { TeePreview } from "@/components/uploads/tee-preview";
import { cn } from "cn";
import type { InkTone } from "@/lib/profiles/types";
import { formatSkuCode } from "@/lib/sections/code";
import { mockupHref } from "@/lib/mockup/preselect";
import { type FileRole } from "@/lib/sections/types";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";
import type { TranslationKey } from "@/lib/i18n/types";
import { EXTRA_ROLES, type ExtraRole } from "@/lib/design-roles";
import { putFile, runPool } from "@/lib/uploads/browser";
import { fromFileList, readDrop, type PickedFile } from "@/lib/uploads/folder-drop";
import { describeKnownDuplicate, findBatchDuplicates, type KnownDuplicate } from "@/lib/uploads/checks/duplicates";
import { countIssues } from "@/lib/uploads/checks/quality";
import { analyzeFile, finalizeFile } from "@/lib/uploads/checks/runner";
import { fileIssues, trimOffer, type DupInfo, type FileCheckState } from "@/lib/uploads/checks/state";
import type { ToneSuggestion } from "@/lib/uploads/checks/pixels";
import {
  addFiles,
  attachOrphan,
  changeFileRole,
  countDesigns,
  countFiles,
  detachFile,
  emptyDraft,
  mergeSkus,
  moveDesign,
  moveDesignToSku,
  moveFile,
  orphanToDesign,
  regroupByFolder,
  removeDesign,
  removeOrphan,
  removeSku,
  setDesignFile,
  splitDesign,
  type DraftDesign,
  type DraftFile,
  type DraftSku,
  type DraftState,
} from "@/lib/uploads/draft";
import { designFileName, extensionOf } from "@/lib/uploads/naming";
import {
  MAX_DESIGNS_PER_SKU,
  MAX_FILES_PER_BATCH,
  MAX_FILES_PER_CALL,
  MAX_FILE_BYTES,
  MAX_SKUS_PER_CALL,
  UPLOAD_EXTENSIONS,
  UPLOAD_MIME_TYPES,
  type PreparedSku,
} from "@/lib/uploads/types";

export type UploadSection = { id: string; name: string; code: string; nextSkuNumber: number; /** Sıradaki boş numaralar (silinmiş SKU boşlukları önce) */ freeSkuNumbers?: number[] };

/** Var olan bir SKU'ya tasarım ekleme kipi */
export type AddTarget = { id: string; code: string; nextNumber: number; sectionId: string; sectionName: string };

type Mime = (typeof UPLOAD_MIME_TYPES)[number];
/** folder: klasörden gelen dosyanın klasör yolu (düz dosya seçiminde null) */
type Handle = { file: File; mime: Mime; ext: string; url: string; folder: string | null };
type FolderMode = "single" | "perFolder";
type DFile = DraftFile<Handle>;
type DDesign = DraftDesign<Handle>;
type DSku = DraftSku<Handle>;
type Draft = DraftState<Handle>;

type RunFile = {
  id: string;
  /** Gösterilen ad: sunucu adı verince Drive adı, öncesinde özgün ad */
  name: string;
  role: FileRole;
  mime: Mime;
  /** Yüklenecek baytlar (kırpıldıysa kırpılmış PNG) */
  file: Blob;
  /** Yüklenecek baytların SHA-256 özeti (kaydedilmek üzere sunucuya iletilir) */
  hash: string | null;
  skuFileId: string | null;
  status: "pending" | "uploading" | "done" | "failed";
  loaded: number;
  error?: string;
};
type RunDesign = { id: string; number: number | null; files: RunFile[] };
type RunSku = { id: string; sectionId: string; skuId: string | null; code: string | null; error?: string; designs: RunDesign[] };

const MB = 1024 * 1024;
const fmtMB = (b: number) => `${(b / MB).toFixed(b < 10 * MB ? 2 : 1)} MB`;
const CONCURRENCY = 3;

/** Yüklenecek son baytlar (kırpma sonrası); `key` kırpma ayarı değişince önbelleği geçersiz kılar. */
type Final = { key: string; blob: Blob | null; size: number; hash: string | null };

function mimeFor(file: File): Mime | null {
  const ext = extensionOf(file.name);
  if (!(UPLOAD_EXTENSIONS as readonly string[]).includes(ext)) return null;
  const byExt: Mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  if (file.type && file.type !== byExt) return null;
  return byExt;
}

const roleKey = (role: FileRole) => `upload.roles.${role}` as TranslationKey;

const selectCls =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

function allFiles(d: DDesign): { role: FileRole; f: DFile }[] {
  const out: { role: FileRole; f: DFile }[] = [{ role: "front", f: d.front }];
  for (const r of EXTRA_ROLES) {
    const f = d[r];
    if (f) out.push({ role: r, f });
  }
  return out;
}

export function UploadClient({
  sections,
  driveConnected,
  mode = "new",
  addTo,
  onDone,
  continueHref,
}: {
  sections: UploadSection[];
  driveConnected: boolean;
  mode?: "new" | "add";
  addTo?: AddTarget;
  onDone?: () => void;
  /** Bitince "devam" baglantisi (bolum, yuklenen SKU kimlikleri) -> adres. Verilmezse eski davranis: /mockup on secimi. */
  continueHref?: (sectionId: string, skuIds: string[]) => string;
}) {
  const t = useT();
  const adding = mode === "add" && !!addTo;
  const canUpload = driveConnected && (adding || sections.length > 0);
  const [draft, setDraft] = useState<Draft>(emptyDraft<Handle>());
  const draftRef = useRef(draft);
  const [folderMode, setFolderMode] = useState<FolderMode>("single");
  const [defaultSectionId, setDefaultSectionId] = useState<string>(sections[0]?.id ?? "");
  const [defaultTone, setDefaultTone] = useState<InkTone>("any");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [phase, setPhase] = useState<"edit" | "uploading" | "done">("edit");
  const [run, setRun] = useState<RunSku[]>([]);
  const [dragging, setDragging] = useState(false);
  // Yükleme öncesi kontroller (dosya kimliğine göre)
  const [checks, setChecks] = useState<Map<string, FileCheckState>>(new Map());
  const [trimOff, setTrimOff] = useState<Set<string>>(new Set());
  const [autoTone, setAutoTone] = useState<Map<string, ToneSuggestion>>(new Map());
  const [dupReport, setDupReport] = useState<Map<string, DupInfo>>(new Map());
  const [dupAllowed, setDupAllowed] = useState<Set<string>>(new Set());
  const [preparing, setPreparing] = useState<{ done: number; total: number } | null>(null);
  const finals = useRef(new Map<string, Final>());
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const idCounter = useRef(0);
  const urls = useRef(new Set<string>());
  const nextId = useCallback((p: string) => `${p}${++idCounter.current}`, []);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  // Nesne URL'leri bileşen kapanırken serbest bırakılır.
  useEffect(() => {
    const set = urls.current;
    return () => {
      for (const u of set) URL.revokeObjectURL(u);
      set.clear();
    };
  }, []);

  const busy = phase === "uploading" || run.some((g) => g.designs.some((d) => d.files.some((f) => f.status === "uploading")));
  useEffect(() => {
    if (!busy) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [busy]);

  const baseSectionId = adding ? addTo.sectionId : defaultSectionId;
  const addOpts = useCallback(
    () => ({ sectionId: baseSectionId, inkTone: defaultTone, newId: nextId, intoSkuId: adding ? addTo.id : undefined }),
    [baseSectionId, defaultTone, nextId, adding, addTo],
  );

  // --- Dosya ekleme ---------------------------------------------------------------------

  /** Ön dosyası `fileId` olan ve tonu elle değiştirilmemiş tasarımın tonunu otomatik öneriyle doldurur. */
  function applyAutoTone(fileId: string, suggestion: ToneSuggestion) {
    setAutoTone((prev) => new Map(prev).set(fileId, suggestion));
    setDraft((prev) => ({
      ...prev,
      skus: prev.skus.map((s) => ({
        ...s,
        designs: s.designs.map((d) => (d.front.id === fileId && !d.toneTouched ? { ...d, inkTone: suggestion.tone } : d)),
      })),
    }));
  }

  /** Dosyayı arka planda (Web Worker) analiz eder; sonuç `checks` içine yazılır. */
  function startAnalysis(fileId: string, file: File) {
    setChecks((prev) => new Map(prev).set(fileId, { state: "analyzing" }));
    void analyzeFile(file).then((res) => {
      const next: FileCheckState = res.ok ? { state: "done", a: res } : { state: "error", error: res.error };
      setChecks((prev) => new Map(prev).set(fileId, next));
      if (res.ok && !res.empty) applyAutoTone(fileId, res.suggestion);
    });
  }

  function makeFile(file: File, mime: Mime, folder: string | null = null): DFile {
    const url = URL.createObjectURL(file);
    urls.current.add(url);
    const id = nextId("f");
    startAnalysis(id, file);
    return { id, name: file.name, handle: { file, mime, ext: extensionOf(file.name), url, folder } };
  }

  function acceptFiles(list: File[]): { file: File; mime: Mime }[] {
    const accepted: { file: File; mime: Mime }[] = [];
    let rejected = 0;
    for (const file of list) {
      const mime = mimeFor(file);
      if (!mime) {
        toast.error(t("upload.toast.unsupported", { name: file.name }));
        rejected++;
      } else if (file.size > MAX_FILE_BYTES) {
        toast.error(t("upload.toast.tooBig", { name: file.name }));
        rejected++;
      } else if (file.size === 0) {
        toast.error(t("upload.toast.empty", { name: file.name }));
        rejected++;
      } else {
        accepted.push({ file, mime });
      }
    }
    const existing = countFiles(draft) + draft.orphans.length;
    const room = Math.max(MAX_FILES_PER_BATCH - existing, 0);
    if (accepted.length > room) {
      toast.error(t("upload.toast.batchLimit", { max: MAX_FILES_PER_BATCH, skipped: accepted.length - room }));
      accepted.length = room;
    }
    if (rejected > 0 && accepted.length > 0) toast.message(t("upload.toast.addedRejected", { added: accepted.length, rejected }));
    return accepted;
  }

  const folderOfDesign = (d: DDesign) => d.front.handle.folder;

  /** Klasör düzeni (tek SKU / alt klasör = SKU) uygulanır; 30'u aşan tasarımlar yeni SKU'ya bölünür. */
  function applyFolderLayout(state: Draft, mode: FolderMode): Draft {
    const r = regroupByFolder(state, folderOfDesign, { perFolder: mode === "perFolder", maxPerSku: MAX_DESIGNS_PER_SKU, newId: nextId });
    for (const n of r.notices) toast.message(n, { duration: 10000 });
    return r.state;
  }

  /** Seçilen/bırakılan dosyaları (klasör bilgisiyle) taslağa ekler; klasörden gelenler adlarına göre tasarımlara gruplanır. */
  function addPicked(picked: PickedFile[]) {
    if (!canUpload || phase !== "edit" || picked.length === 0) return;
    const fromFolder = picked.some((p) => p.folder !== null);
    let list = picked;
    if (fromFolder) {
      // Klasörlerde görsel olmayan dosyalar olağandır: tek tek hata vermek yerine sessizce atlanır, sayısı bildirilir.
      list = picked.filter((p) => mimeFor(p.file) !== null);
      if (list.length < picked.length) toast.message(t("upload.toast.skippedNonImage", { count: picked.length - list.length }));
    }
    const accepted = acceptFiles(list.map((p) => p.file));
    if (accepted.length === 0) return;
    const folderByFile = new Map(list.map((p) => [p.file, p.folder]));
    let next = addFiles(
      draftRef.current,
      accepted.map((a) => makeFile(a.file, a.mime, folderByFile.get(a.file) ?? null)),
      { ...addOpts(), keyScope: (f) => (f.handle as Handle).folder ?? "" },
    );
    if (fromFolder && !adding) next = applyFolderLayout(next, folderMode);
    setDraft(next);
    setSelected(new Set());
  }

  function addFilesFromList(list: File[]) {
    addPicked(list.map((file) => ({ file, folder: null })));
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    addFilesFromList(Array.from(e.target.files ?? []));
    e.target.value = "";
  }

  function onPickFolder(e: React.ChangeEvent<HTMLInputElement>) {
    const r = fromFileList(e.target.files ?? []);
    if (r.truncated) toast.error(t("upload.toast.folderTruncated"));
    addPicked(r.picked);
    e.target.value = "";
  }

  function changeFolderMode(mode: FolderMode) {
    setFolderMode(mode);
    setDraft(applyFolderLayout(draftRef.current, mode));
    setSelected(new Set());
  }

  function onDropFiles(dt: DataTransfer) {
    // webkitGetAsEntry yalnızca bu (senkron) çağrıda geçerlidir; readDrop girdileri hemen toplar.
    void readDrop(dt).then((r) => {
      if (r.truncated) toast.error(t("upload.toast.folderTruncated"));
      addPicked(r.picked);
    });
  }

  // --- Önizleme düzenleme: dosya taşıma, ayırma, tasarımı başka SKU'ya taşıma --------------------

  function onMoveFile(fileId: string, designId: string, role: FileRole, target: string) {
    const [tid, trole] = target.split(":") as [string, ExtraRole];
    if (tid === designId && role !== "front") setDraft((prev) => changeFileRole(prev, designId, role as ExtraRole, trole));
    else setDraft((prev) => moveFile(prev, fileId, tid, trole));
  }

  function onDetachFile(designId: string, role: ExtraRole, fileId: string) {
    const id = nextId("d");
    setDraft((prev) => detachFile(prev, designId, role, id));
    const c = checks.get(fileId);
    if (c?.state === "done" && !c.a.empty) applyAutoTone(fileId, c.a.suggestion);
  }

  function onMoveDesignToSku(designId: string, skuId: string) {
    setDraft((prev) => moveDesignToSku(prev, designId, skuId, MAX_DESIGNS_PER_SKU));
  }

  const hasFolderDesigns = draft.skus.some((s) => s.designs.some((d) => d.front.handle.folder !== null));

  // --- Düzenleme --------------------------------------------------------------------------

  const mapSku = (id: string, fn: (s: DSku) => DSku) =>
    setDraft((prev) => ({ ...prev, skus: prev.skus.map((s) => (s.id === id ? fn(s) : s)) }));
  const mapDesign = (id: string, fn: (d: DDesign) => DDesign) =>
    setDraft((prev) => ({ ...prev, skus: prev.skus.map((s) => ({ ...s, designs: s.designs.map((d) => (d.id === id ? fn(d) : d)) })) }));

  function changeDefaultSection(id: string) {
    setDefaultSectionId(id);
    setDraft((prev) => ({ ...prev, skus: prev.skus.map((s) => (s.sectionTouched ? s : { ...s, sectionId: id })) }));
  }

  function changeDefaultTone(tone: InkTone) {
    setDefaultTone(tone);
    setDraft((prev) => ({
      ...prev,
      skus: prev.skus.map((s) => ({ ...s, designs: s.designs.map((d) => (d.toneTouched ? d : { ...d, inkTone: tone })) })),
    }));
  }

  function attachFromPicker(designId: string, role: ExtraRole, list: File[]) {
    const file = list[0];
    if (!file) return;
    const accepted = acceptFiles([file]);
    if (accepted.length === 0) return;
    setDraft((prev) => setDesignFile(prev, designId, role, makeFile(accepted[0].file, accepted[0].mime)));
  }

  const mergedDesignCount = draft.skus.filter((s) => selected.has(s.id)).reduce((n, s) => n + s.designs.length, 0);

  function merge() {
    setDraft((prev) => mergeSkus(prev, selected));
    setSelected(new Set());
  }

  function split(designId: string) {
    const id = nextId("s");
    setDraft((prev) => splitDesign(prev, designId, id));
  }

  // --- Doğrulama ve SKU kodu önizlemesi ----------------------------------------------------

  const sectionById = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);

  const estimates = useMemo(() => {
    const counters = new Map<string, number>();
    const codes = new Map<string, string>();
    const ranges = new Map<string, { first: string; last: string; count: number }>();
    if (adding) {
      for (const s of draft.skus) codes.set(s.id, addTo.code);
      return { codes, ranges };
    }
    for (const s of draft.skus) {
      const sec = sectionById.get(s.sectionId);
      if (!sec) continue;
      // Silinmiş SKU boşlukları önce doldurulur (sunucudaki numara ayırmayla aynı sıra)
      const i = counters.get(sec.id) ?? 0;
      counters.set(sec.id, i + 1);
      const free = sec.freeSkuNumbers ?? [];
      const n = free[i] ?? (free.length ? free[free.length - 1] + (i - free.length + 1) : sec.nextSkuNumber + i);
      const code = formatSkuCode(sec.code, n);
      codes.set(s.id, code);
      const r = ranges.get(sec.id);
      ranges.set(sec.id, { first: r?.first ?? code, last: code, count: (r?.count ?? 0) + 1 });
    }
    return { codes, ranges };
  }, [draft.skus, sectionById, adding, addTo]);

  /** Dosyanın taşınabileceği boş arka/kol yuvaları (aynı tasarımın diğer yuvası dahil). */
  function moveTargets(designId: string, role: FileRole): { value: string; label: string }[] {
    const out: { value: string; label: string }[] = [];
    const src = draft.skus.flatMap((s) => s.designs).find((d) => d.id === designId);
    if (role === "front" && EXTRA_ROLES.some((r) => src?.[r])) return out;
    draft.skus.forEach((s, si) => {
      const code = estimates.codes.get(s.id) ?? t("upload.nthSku", { n: si + 1 });
      s.designs.forEach((td, ti) => {
        for (const r of EXTRA_ROLES) {
          if (td[r] !== null || (td.id === designId && (role === "front" || r === role))) continue;
          out.push({ value: `${td.id}:${r}`, label: `${code} · ${t("upload.nthDesign", { n: (adding ? addTo.nextNumber - 1 : 0) + ti + 1 })} → ${t(roleKey(r))}` });
        }
      });
    });
    return out;
  }

  const errors = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const s of draft.skus) {
      const errs: string[] = [];
      if (!adding && (!s.sectionId || !sectionById.has(s.sectionId))) errs.push(t("upload.err.sectionRequired"));
      if (s.designs.length === 0) errs.push(t("upload.err.needDesign"));
      const existing = adding ? addTo.nextNumber - 1 : 0;
      if (s.designs.length + existing > MAX_DESIGNS_PER_SKU) errs.push(t("upload.err.maxDesigns", { max: MAX_DESIGNS_PER_SKU }));
      if (errs.length) out.set(s.id, errs);
    }
    return out;
  }, [draft.skus, sectionById, adding, addTo, t]);

  /** Taslaktaki her dosya: rol + kontrol sonucu + sorunlar (analiz sürerken kısmi) */
  const fileInfos = useMemo(() => {
    const out: { id: string; role: FileRole; file: File; mime: Mime; check: FileCheckState | undefined; issues: ReturnType<typeof fileIssues> }[] = [];
    for (const s of draft.skus) {
      for (const d of s.designs) {
        for (const { role, f } of allFiles(d)) {
          const check = checks.get(f.id);
          out.push({ id: f.id, role, file: f.handle.file, mime: f.handle.mime, check, issues: fileIssues(role, f.handle.mime, f.handle.file.size, check) });
        }
      }
    }
    return out;
  }, [draft.skus, checks]);

  const checkTotals = useMemo(() => {
    let warn = 0;
    let block = 0;
    let analyzing = 0;
    for (const i of fileInfos) {
      const c = countIssues(i.issues);
      warn += c.warn;
      block += c.block;
      if (!i.check || i.check.state === "analyzing") analyzing++;
    }
    return { warn, block, analyzing, dup: dupReport.size };
  }, [fileInfos, dupReport]);

  const totalFiles = countFiles(draft);
  const totalDesigns = countDesigns(draft);
  const totalBytes = draft.skus.reduce(
    (n, s) => n + s.designs.reduce((m, d) => m + allFiles(d).reduce((k, x) => k + x.f.handle.file.size, 0), 0),
    0,
  );

  // --- Yükleme ------------------------------------------------------------------------------

  const patchFile = useCallback((fileId: string, patch: Partial<RunFile>) => {
    setRun((prev) =>
      prev.map((g) => ({
        ...g,
        designs: g.designs.map((d) => ({ ...d, files: d.files.map((f) => (f.id === fileId ? { ...f, ...patch } : f)) })),
      })),
    );
  }, []);

  const uploadOne = useCallback(
    async (f: RunFile, uploadUrl: string) => {
      if (!f.skuFileId) return;
      patchFile(f.id, { status: "uploading", loaded: 0, error: undefined });
      let lastPct = -1;
      try {
        const { id } = await putFile(uploadUrl, f.file, f.mime, (loaded, total) => {
          const pct = Math.floor((loaded / Math.max(total, 1)) * 100);
          if (pct !== lastPct) {
            lastPct = pct;
            patchFile(f.id, { loaded });
          }
        });
        const res = await completeFileAction({ skuFileId: f.skuFileId, driveFileId: id, contentHash: f.hash });
        if (!res.ok) throw Object.assign(new Error(res.error), { reported: true });
        patchFile(f.id, { status: "done", loaded: f.file.size, error: undefined });
      } catch (err) {
        const msg = err instanceof Error ? err.message : t("upload.err.uploadFailed");
        if (!(err as { reported?: boolean }).reported) {
          await failFileAction(f.skuFileId, msg).catch(() => undefined);
        }
        patchFile(f.id, { status: "failed", error: msg });
      }
    },
    [patchFile, t],
  );

  function payloadDesign(d: DDesign) {
    return {
      clientKey: d.id,
      inkTone: d.inkTone,
      originalName: d.front.name,
      files: allFiles(d).map(({ role, f }) => ({
        clientKey: f.id,
        name: f.name,
        role,
        ext: f.handle.ext as (typeof UPLOAD_EXTENSIONS)[number],
        mimeType: f.handle.mime,
        size: finals.current.get(f.id)?.size ?? f.handle.file.size,
      })),
    };
  }

  /** Sunucu çağrılarına bölünmüş birimler: yeni kipte SKU grupları, ekleme kipinde tasarım grupları. */
  function planCalls(snapshot: DSku[]): {
    designIds: Set<string>;
    call: () => Promise<{ ok: true; skus: PreparedSku[] } | { ok: false; error: string }>;
  }[] {
    const origin = window.location.origin;
    const fileCount = (d: DDesign) => allFiles(d).length;
    if (adding) {
      const sku = snapshot[0];
      const chunks: DDesign[][] = [];
      let cur: DDesign[] = [];
      let n = 0;
      for (const d of sku.designs) {
        if (cur.length > 0 && n + fileCount(d) > MAX_FILES_PER_CALL) {
          chunks.push(cur);
          cur = [];
          n = 0;
        }
        cur.push(d);
        n += fileCount(d);
      }
      if (cur.length) chunks.push(cur);
      return chunks.map((designs) => ({
        designIds: new Set(designs.map((d) => d.id)),
        call: async () => {
          const res = await prepareAddDesignsAction({ origin, skuId: addTo!.id, designs: designs.map(payloadDesign) });
          return res.ok ? { ok: true as const, skus: [{ ...res.data.sku, clientKey: sku.id }] } : res;
        },
      }));
    }
    const batches: DSku[][] = [];
    let cur: DSku[] = [];
    let n = 0;
    for (const s of snapshot) {
      const c = s.designs.reduce((m, d) => m + fileCount(d), 0);
      if (cur.length > 0 && (cur.length >= MAX_SKUS_PER_CALL || n + c > MAX_FILES_PER_CALL)) {
        batches.push(cur);
        cur = [];
        n = 0;
      }
      cur.push(s);
      n += c;
    }
    if (cur.length) batches.push(cur);
    return batches.map((batch) => ({
      designIds: new Set(batch.flatMap((s) => s.designs.map((d) => d.id))),
      call: async () => {
        const res = await prepareUploadAction({
          origin,
          skus: batch.map((s) => ({ clientKey: s.id, sectionId: s.sectionId, designs: s.designs.map(payloadDesign) })),
        });
        return res.ok ? { ok: true as const, skus: res.data.skus } : res;
      },
    }));
  }

  /**
   * Yüklemeden önce: (1) her dosyanın yüklenecek son baytlarını üretir (kırpma açıksa tam çözünürlükte kırpar),
   * (2) SHA-256 özetlerini hesaplar, (3) aynı yüklemedeki ve daha önce yüklenmiş tekrarları arar.
   * Karar bekleyen tekrar varsa false döner (kullanıcı "Yine de yükle" / "Atla" der, sonra tekrar yükler).
   */
  async function prepareFinals(): Promise<boolean> {
    const items = fileInfos;
    setPreparing({ done: 0, total: items.length });
    try {
      let done = 0;
      for (const it of items) {
        const offer = trimOffer(it.mime, it.check);
        const trim = offer && !trimOff.has(it.id) ? offer : null;
        const key = trim ? `${trim.x},${trim.y},${trim.width},${trim.height}` : "orig";
        if (finals.current.get(it.id)?.key !== key) {
          const fin = await finalizeFile(it.file, trim);
          if (fin.size > MAX_FILE_BYTES) {
            toast.error(t("upload.toast.tooBigAfterTrim", { name: it.file.name }));
            return false;
          }
          finals.current.set(it.id, { key, blob: fin.blob, size: fin.size, hash: fin.hash });
        }
        setPreparing({ done: ++done, total: items.length });
      }

      const hashed = items.map((it) => ({ id: it.id, hash: finals.current.get(it.id)?.hash ?? null }));
      const batch = findBatchDuplicates(hashed);
      const known = new Map<string, KnownDuplicate[]>();
      const hashes = [...new Set(hashed.flatMap((h) => (h.hash ? [h.hash] : [])))];
      if (hashes.length > 0) {
        try {
          const res = await findDuplicateHashesAction(hashes);
          if (res.ok) for (const m of res.data.matches) known.set(m.hash, [...(known.get(m.hash) ?? []), m]);
          else toast.warning(t("upload.toast.dupCheckFailed", { error: res.error }));
        } catch {
          toast.warning(t("upload.toast.dupCheckFailedContinue"));
        }
      }

      const nameOf = new Map(items.map((i) => [i.id, i.file.name]));
      const report = new Map<string, DupInfo>();
      for (const h of hashed) {
        if (!h.hash || dupAllowed.has(h.id)) continue;
        const k = known.get(h.hash);
        if (k && k.length > 0) {
          report.set(h.id, { kind: "known", text: describeKnownDuplicate(k[0]) + (k.length > 1 ? ` (+${k.length - 1})` : "") });
        } else if (batch.has(h.id)) {
          report.set(h.id, { kind: "batch", text: nameOf.get(batch.get(h.id)!) ?? t("upload.otherFile") });
        }
      }
      setDupReport(report);
      if (report.size > 0) {
        toast.warning(t("upload.toast.dupsFound", { count: report.size }));
        return false;
      }
      return true;
    } catch {
      toast.error(t("upload.toast.prepareFailed"));
      return false;
    } finally {
      setPreparing(null);
    }
  }

  function skipDup(designId: string, role: FileRole) {
    const design = draft.skus.flatMap((s) => s.designs).find((d) => d.id === designId);
    if (design) {
      setDupReport((prev) => {
        const next = new Map(prev);
        if (role === "front") for (const x of allFiles(design)) next.delete(x.f.id);
        else {
          const f = design[role];
          if (f) next.delete(f.id);
        }
        return next;
      });
    }
    setDraft((prev) => (role === "front" ? removeDesign(prev, designId) : setDesignFile(prev, designId, role, null)));
  }

  async function startUpload() {
    if (!canUpload || errors.size > 0 || draft.skus.length === 0 || phase !== "edit" || preparing) return;
    if (checkTotals.block > 0 || checkTotals.analyzing > 0) return;
    if (!(await prepareFinals())) return;
    const snapshot = draft.skus;
    const byFileId = new Map<string, { file: Blob; hash: string | null; mime: Mime; role: FileRole; name: string }>();
    const initial: RunSku[] = snapshot.map((s) => ({
      id: s.id,
      sectionId: adding ? addTo.sectionId : s.sectionId,
      skuId: adding ? addTo.id : null,
      code: adding ? addTo.code : null,
      designs: s.designs.map((d) => ({
        id: d.id,
        number: null,
        files: allFiles(d).map(({ role, f }) => {
          const fin = finals.current.get(f.id);
          const blob = fin?.blob ?? f.handle.file;
          byFileId.set(f.id, { file: blob, hash: fin?.hash ?? null, mime: f.handle.mime, role, name: f.name });
          return {
            id: f.id,
            name: f.name,
            role,
            mime: f.handle.mime,
            file: blob,
            hash: fin?.hash ?? null,
            skuFileId: null,
            status: "pending" as const,
            loaded: 0,
          };
        }),
      })),
    }));
    setRun(initial);
    setPhase("uploading");

    for (const { designIds, call } of planCalls(snapshot)) {
      let res: Awaited<ReturnType<typeof call>>;
      try {
        res = await call();
      } catch {
        res = { ok: false, error: t("upload.err.serverUnreachable") };
      }

      if (!res.ok) {
        // Bu çağrıdaki tasarımlar hata alır; sonraki çağrılar yine denenir.
        const errMsg = res.error;
        setRun((prev) =>
          prev.map((g) => ({
            ...g,
            designs: g.designs.map((d) =>
              designIds.has(d.id)
                ? { ...d, files: d.files.map((f) => ({ ...f, status: "failed" as const, error: errMsg })) }
                : d,
            ),
          })),
        );
        continue;
      }

      const tasks: { file: RunFile; url: string }[] = [];
      for (const s of res.skus) {
        for (const d of s.designs) {
          for (const p of d.files) {
            const src = byFileId.get(p.clientKey);
            if (!src || !p.uploadUrl || !p.skuFileId) continue;
            tasks.push({
              url: p.uploadUrl,
              file: {
                id: p.clientKey,
                name: p.fileName ?? src.name,
                role: src.role,
                mime: src.mime,
                file: src.file,
                hash: src.hash,
                skuFileId: p.skuFileId,
                status: "pending",
                loaded: 0,
              },
            });
          }
        }
      }
      const prepared = new Map(res.skus.map((s) => [s.clientKey, s]));
      setRun((prev) =>
        prev.map((g) => {
          const s = prepared.get(g.id);
          if (!s) return g;
          const designs = new Map(s.designs.map((d) => [d.clientKey, d]));
          return {
            ...g,
            skuId: s.skuId ?? g.skuId,
            code: s.code ?? g.code,
            error: s.error ?? g.error,
            designs: g.designs.map((d) => {
              const pd = designs.get(d.id);
              if (!pd) return s.error ? { ...d, files: d.files.map((f) => ({ ...f, status: "failed" as const, error: s.error })) } : d;
              const files = new Map(pd.files.map((f) => [f.clientKey, f]));
              return {
                ...d,
                number: pd.number,
                files: d.files.map((f) => {
                  const p = files.get(f.id);
                  if (!p) return f;
                  const name = p.fileName ?? f.name;
                  if (p.error || !p.uploadUrl) {
                    return { ...f, name, skuFileId: p.skuFileId, status: "failed" as const, error: p.error ?? t("upload.err.noUploadUrl") };
                  }
                  return { ...f, name, skuFileId: p.skuFileId };
                }),
              };
            }),
          };
        }),
      );
      await runPool(tasks, CONCURRENCY, (t) => uploadOne(t.file, t.url));
    }
    setPhase("done");
    onDone?.();
  }

  async function retry(f: RunFile) {
    if (!f.skuFileId) return;
    patchFile(f.id, { status: "uploading", loaded: 0, error: undefined });
    const res = await retryFileAction(f.skuFileId);
    if (!res.ok) {
      patchFile(f.id, { status: "failed", error: res.error });
      return;
    }
    await uploadOne(f, res.data.uploadUrl);
  }

  function reset() {
    for (const u of urls.current) URL.revokeObjectURL(u);
    urls.current.clear();
    setDraft(emptyDraft<Handle>());
    setChecks(new Map());
    setTrimOff(new Set());
    setAutoTone(new Map());
    setDupReport(new Map());
    setDupAllowed(new Set());
    finals.current.clear();
    setSelected(new Set());
    setRun([]);
    setPhase("edit");
  }

  // --- Görünüm --------------------------------------------------------------------------------

  const notices = (
    <>
      {!driveConnected && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <p>
            {t("upload.driveNotConnected")}{" "}
            <Link href="/settings" className="font-medium underline underline-offset-4">
              {t("upload.goToSettings")}
            </Link>
          </p>
        </div>
      )}
      {!adding && sections.length === 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <p>
            {t("upload.noSections")}{" "}
            <Link href="/bolumler" className="font-medium underline underline-offset-4">
              {t("upload.goToSections")}
            </Link>
          </p>
        </div>
      )}
    </>
  );

  if (phase !== "edit") {
    return (
      <div className="space-y-4">
        {notices}
        <RunView run={run} phase={phase} sections={sectionById} addTo={adding ? addTo : undefined} onRetry={retry} onReset={reset} busy={busy} continueHref={continueHref} />
      </div>
    );
  }

  const designChoices = (role: ExtraRole) =>
    draft.skus.flatMap((s) =>
      s.designs
        .map((d, i) => ({ s, d, i }))
        .filter((x) => x.d[role] === null)
        .map(({ s, d, i }) => ({
          id: d.id,
          label: `${estimates.codes.get(s.id) ?? "SKU"} · ${t("upload.nthDesign", { n: (adding ? addTo.nextNumber - 1 : 0) + i + 1 })} — ${d.front.name}`,
        })),
    );

  return (
    <div className="space-y-4">
      {notices}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (canUpload) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onDropFiles(e.dataTransfer);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 text-center transition-colors",
          dragging ? "border-primary bg-primary/5" : "border-border",
          !canUpload && "opacity-60",
        )}
      >
        <Upload className="size-8 text-muted-foreground" />
        <div>
          <p className="font-medium">
            {adding ? t("upload.dropAdd", { code: addTo.code }) : t("upload.drop")}
          </p>
          <p className="text-sm text-muted-foreground">
            {t("upload.dropHint", { max: MAX_FILES_PER_BATCH })} {adding ? t("upload.dropHintAdd") : t("upload.dropHintNew")}{" "}
            {t("upload.dropHintNaming")} (<span className="font-mono">cat.png</span>, <span className="font-mono">cat_back.png</span>,{" "}
            <span className="font-mono">cat_sleeve.png</span>; <span className="font-mono">front/ön/f</span>,{" "}
            <span className="font-mono">back/arka/b</span>, <span className="font-mono">sleeve/kol/sagkol</span>,{" "}
            <span className="font-mono">solkol</span>, <span className="font-mono">sagkolic</span>, <span className="font-mono">solkolic</span>,{" "}
            <span className="font-mono">yaka/collar</span>).
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          onChange={onPick}
          data-testid="file-input"
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          hidden
          onChange={onPickFolder}
          data-testid="folder-input"
          {...({ webkitdirectory: "" } as Record<string, string>)}
        />
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" disabled={!canUpload} onClick={() => inputRef.current?.click()}>
            {t("upload.pickFiles")}
          </Button>
          <Button type="button" variant="outline" disabled={!canUpload} onClick={() => folderInputRef.current?.click()}>
            <FolderOpen /> {t("upload.pickFolder")}
          </Button>
        </div>
      </div>

      {(draft.skus.length > 0 || draft.orphans.length > 0) && (
        <>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-xl border bg-card p-4">
            {!adding && (
              <label className="space-y-1 text-sm">
                <span className="block text-xs font-medium text-muted-foreground">{t("upload.defaultSection")}</span>
                <select
                  className={cn(selectCls, "w-52")}
                  value={defaultSectionId}
                  onChange={(e) => changeDefaultSection(e.target.value)}
                  aria-label={t("upload.defaultSection")}
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="space-y-1">
              <span className="block text-xs font-medium text-muted-foreground">{t("upload.defaultTone")}</span>
              <ToneControl value={defaultTone} onChange={changeDefaultTone} label={t("upload.defaultToneLabel")} />
            </div>
            {!adding && hasFolderDesigns && (
              <label className="space-y-1 text-sm">
                <span className="block text-xs font-medium text-muted-foreground">{t("upload.folderLayout")}</span>
                <select
                  className={cn(selectCls, "w-64")}
                  value={folderMode}
                  onChange={(e) => changeFolderMode(e.target.value as FolderMode)}
                  aria-label={t("upload.folderLayout")}
                  title={t("upload.folderLayoutTitle")}
                >
                  <option value="single">{t("upload.layoutSingle")}</option>
                  <option value="perFolder">{t("upload.layoutPerFolder")}</option>
                </select>
              </label>
            )}
            <p className="ml-auto text-sm tabular-nums text-muted-foreground" data-testid="counters">
              {t("upload.counters", { skus: draft.skus.length, designs: totalDesigns, files: totalFiles, size: fmtMB(totalBytes) })}
            </p>
          </div>

          {!adding && (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" disabled={selected.size < 2 || mergedDesignCount > MAX_DESIGNS_PER_SKU} onClick={merge} title={mergedDesignCount > MAX_DESIGNS_PER_SKU ? t("upload.mergeTooMany", { count: mergedDesignCount, max: MAX_DESIGNS_PER_SKU }) : undefined}>
                <Combine /> {t("upload.merge")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={draft.skus.length === 0 || selected.size === draft.skus.length}
                onClick={() => setSelected(new Set(draft.skus.map((s) => s.id)))}
              >
                {t("upload.selectAll")}
              </Button>
              <Button type="button" variant="ghost" size="sm" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>
                {t("upload.clearSelection")}
              </Button>
              <span className="text-xs text-muted-foreground">{t("upload.selectedHint", { count: selected.size })}</span>
            </div>
          )}

          {estimates.ranges.size > 0 && (
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              {[...estimates.ranges].map(([sid, r]) => (
                <Badge key={sid} variant="outline" className="font-normal">
                  {sectionById.get(sid)?.name}: <span className="font-mono">{r.count === 1 ? r.first : `${r.first} – ${r.last}`}</span> · {t("upload.estimated")}
                </Badge>
              ))}
            </div>
          )}

          {draft.orphans.length > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3" data-testid="orphans">
              <p className="flex items-center gap-2 text-sm font-medium">
                <AlertTriangle className="size-4 text-amber-600" /> {t("upload.orphans", { count: draft.orphans.length })}
              </p>
              <ul className="space-y-1.5">
                {draft.orphans.map((o) => {
                  const choices = designChoices(o.role);
                  return (
                    <li key={o.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge variant="outline">{t(roleKey(o.role))}</Badge>
                      <span className="max-w-[16rem] truncate font-mono text-xs" title={o.name}>
                        {o.name}
                      </span>
                      <select
                        className={cn(selectCls, "h-7 w-64 max-w-full")}
                        value=""
                        onChange={(e) => e.target.value && setDraft((prev) => attachOrphan(prev, o.id, e.target.value))}
                        aria-label={t("upload.orphanAttachAria", { name: o.name })}
                        disabled={choices.length === 0}
                      >
                        <option value="">{choices.length === 0 ? t("upload.noFreeDesign") : t("upload.attachToDesign")}</option>
                        {choices.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <Button type="button" size="xs" variant="outline" onClick={() => {
                          setDraft((prev) => orphanToDesign(prev, o.id, addOpts()));
                          const c = checks.get(o.id);
                          if (c?.state === "done" && !c.a.empty) applyAutoTone(o.id, c.a.suggestion);
                        }}
                      >
                        {t("upload.makeFront")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setDraft((prev) => removeOrphan(prev, o.id))}
                        aria-label={t("upload.removeFileAria", { name: o.name })}
                      >
                        <X />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="space-y-3">
            {draft.skus.map((s, si) => (
              <SkuCard
                key={s.id}
                sku={s}
                index={si}
                code={estimates.codes.get(s.id)}
                sections={sections}
                adding={adding}
                numberBase={adding ? addTo.nextNumber - 1 : 0}
                selected={selected.has(s.id)}
                errors={errors.get(s.id) ?? []}
                onSelect={(on) =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (on) next.add(s.id);
                    else next.delete(s.id);
                    return next;
                  })
                }
                onSection={(v) => mapSku(s.id, (x) => ({ ...x, sectionId: v, sectionTouched: true }))}
                onRemoveSku={() => {
                  setDraft((prev) => removeSku(prev, s.id));
                  setSelected((prev) => {
                    const next = new Set(prev);
                    next.delete(s.id);
                    return next;
                  });
                }}
                onTone={(did, v) => mapDesign(did, (d) => ({ ...d, inkTone: v, toneTouched: true }))}
                onMove={(did, dir) => setDraft((prev) => moveDesign(prev, did, dir))}
                onRemoveDesign={(did) => setDraft((prev) => removeDesign(prev, did))}
                onSplit={(did) => split(did)}
                onAttach={attachFromPicker}
                onRemoveFile={(did, role) => setDraft((prev) => setDesignFile(prev, did, role, null))}
                checks={checks}
                trimOff={trimOff}
                autoTone={autoTone}
                dupReport={dupReport}
                onTrim={(fid, on) =>
                  setTrimOff((prev) => {
                    const next = new Set(prev);
                    if (on) next.delete(fid);
                    else next.add(fid);
                    return next;
                  })
                }
                onAllowDup={(fid) => {
                  setDupAllowed((prev) => new Set(prev).add(fid));
                  setDupReport((prev) => {
                    const next = new Map(prev);
                    next.delete(fid);
                    return next;
                  });
                }}
                onSkipDup={skipDup}
                moveTargets={moveTargets}
                onMoveFile={onMoveFile}
                onDetachFile={onDetachFile}
                skuTargets={draft.skus.filter((o) => o.id !== s.id && o.designs.length < MAX_DESIGNS_PER_SKU).map((o) => ({ id: o.id, label: `${estimates.codes.get(o.id) ?? t("upload.nthSku", { n: draft.skus.indexOf(o) + 1 })} (${t("upload.designsCount", { count: o.designs.length })})` }))}
                onMoveDesignToSku={onMoveDesignToSku}
              />
            ))}
          </div>

          <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-xl border bg-background/95 p-3 backdrop-blur">
            <Button
              type="button"
              onClick={startUpload}
              disabled={errors.size > 0 || !canUpload || draft.skus.length === 0 || checkTotals.block > 0 || checkTotals.analyzing > 0 || !!preparing}
            >
              {preparing ? <Loader2 className="animate-spin" /> : <Upload />}{" "}
              {preparing
                ? t("upload.preparing", { done: preparing.done, total: preparing.total })
                : t("upload.uploadButton", { skus: draft.skus.length, designs: totalDesigns, files: totalFiles })}
            </Button>
            <ChecksSummary warn={checkTotals.warn} block={checkTotals.block} dup={checkTotals.dup} analyzing={checkTotals.analyzing} />
            {checkTotals.block > 0 && <p className="text-sm text-destructive">{t("upload.blockedFiles")}</p>}
            <Button type="button" variant="ghost" onClick={reset}>
              {t("upload.clear")}
            </Button>
            {errors.size > 0 && <p className="text-sm text-destructive">{t("upload.skuErrors", { count: errors.size })}</p>}
            {draft.orphans.length > 0 && <p className="text-sm text-amber-600">{t("upload.orphansNotUploaded", { count: draft.orphans.length })}</p>}
          </div>
        </>
      )}
    </div>
  );
}

function Preview({ url, alt, className }: { url: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("overflow-hidden rounded-lg bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]", className)}>
      {!failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- yerel nesne URL'si
        <img src={url} alt={alt} className="size-full object-contain" onError={() => setFailed(true)} />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOff className="size-5" />
        </div>
      )}
    </div>
  );
}

function SkuCard({
  sku,
  index,
  code,
  sections,
  adding,
  numberBase,
  selected,
  errors,
  onSelect,
  onSection,
  onRemoveSku,
  onTone,
  onMove,
  onRemoveDesign,
  onSplit,
  onAttach,
  onRemoveFile,
  checks,
  trimOff,
  autoTone,
  dupReport,
  onTrim,
  onAllowDup,
  onSkipDup,
  moveTargets,
  onMoveFile,
  onDetachFile,
  skuTargets,
  onMoveDesignToSku,
}: {
  sku: DSku;
  index: number;
  code: string | undefined;
  sections: UploadSection[];
  adding: boolean;
  numberBase: number;
  selected: boolean;
  errors: string[];
  onSelect: (on: boolean) => void;
  onSection: (v: string) => void;
  onRemoveSku: () => void;
  onTone: (designId: string, v: InkTone) => void;
  onMove: (designId: string, dir: -1 | 1) => void;
  onRemoveDesign: (designId: string) => void;
  onSplit: (designId: string) => void;
  onAttach: (designId: string, role: ExtraRole, files: File[]) => void;
  onRemoveFile: (designId: string, role: ExtraRole) => void;
  checks: Map<string, FileCheckState>;
  trimOff: Set<string>;
  autoTone: Map<string, ToneSuggestion>;
  dupReport: Map<string, DupInfo>;
  onTrim: (fileId: string, on: boolean) => void;
  onAllowDup: (fileId: string) => void;
  onSkipDup: (designId: string, role: FileRole) => void;
  moveTargets: (designId: string, role: FileRole) => { value: string; label: string }[];
  onMoveFile: (fileId: string, designId: string, role: FileRole, target: string) => void;
  onDetachFile: (designId: string, role: ExtraRole, fileId: string) => void;
  skuTargets: { id: string; label: string }[];
  onMoveDesignToSku: (designId: string, skuId: string) => void;
}) {
  const t = useT();
  return (
    <div
      className={cn("space-y-3 rounded-xl border bg-card p-3", errors.length > 0 && "border-destructive/60", selected && "ring-2 ring-primary")}
      data-testid="sku-card"
    >
      <div className="flex flex-wrap items-center gap-2">
        {!adding && <Checkbox checked={selected} onCheckedChange={(v) => onSelect(v === true)} aria-label={t("upload.card.selectSku", { n: index + 1 })} />}
        <span className="text-sm tabular-nums text-muted-foreground">{index + 1}.</span>
        {code && (
          <span className="font-mono text-sm font-medium" title={adding ? undefined : t("upload.card.estimatedTitle")}>
            {code} {!adding && <span className="font-sans text-xs font-normal text-muted-foreground">· {t("upload.estimated")}</span>}
          </span>
        )}
        {!adding && (
          <select
            className={cn(selectCls, "w-44", !sku.sectionId && "border-destructive")}
            value={sku.sectionId}
            onChange={(e) => onSection(e.target.value)}
            aria-label={t("upload.card.section")}
          >
            <option value="">{t("upload.card.pickSection")}</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <span
          className={cn("text-xs tabular-nums", sku.designs.length > MAX_DESIGNS_PER_SKU ? "font-medium text-destructive" : "text-muted-foreground")}
        >
          {t("upload.card.designsOfMax", { count: sku.designs.length, max: MAX_DESIGNS_PER_SKU })}
        </span>
        {!adding && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ml-auto text-muted-foreground hover:text-destructive"
            onClick={onRemoveSku}
            aria-label={t("upload.card.removeSku")}
            title={t("upload.card.removeSku")}
          >
            <Trash2 />
          </Button>
        )}
      </div>

      <ul className="space-y-2">
        {sku.designs.map((d, i) => {
          const n = numberBase + i + 1;
          return (
            <li key={d.id} className="flex flex-col gap-3 rounded-lg bg-muted/40 p-2 sm:flex-row" data-testid="design-row">
              <div className="flex shrink-0 gap-2 self-start">
                <Preview url={d.front.handle.url} alt={d.front.name} className="size-20" />
                {EXTRA_ROLES.some((r) => d[r]) && (
                  <div className="flex max-h-20 flex-col flex-wrap gap-1">
                    {EXTRA_ROLES.map((r) => {
                      const f = d[r];
                      return f ? <Preview key={r} url={f.handle.url} alt={f.name} className="size-9" /> : null;
                    })}
                  </div>
                )}
              </div>
              <TeePreview src={d.front.handle.url} tone={d.inkTone} suggested={autoTone.get(d.front.id)?.tone ?? null} className="self-start" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold tabular-nums">{t("upload.card.design", { n })}</span>
                  {d.front.handle.folder && (
                    <span className="inline-flex max-w-[12rem] items-center gap-1 truncate text-xs text-muted-foreground" title={d.front.handle.folder}>
                      <FolderOpen className="size-3 shrink-0" /> {d.front.handle.folder.split("/").pop()}
                    </span>
                  )}
                  <ToneControl value={d.inkTone} onChange={(v) => onTone(d.id, v)} label={t("upload.card.toneLabel", { n })} />
                  {!d.toneTouched && autoTone.get(d.front.id)?.tone === d.inkTone && <AutoToneBadge confidence={autoTone.get(d.front.id)!.confidence} />}
                  <div className="ml-auto flex items-center gap-1">
                    <Button type="button" variant="outline" size="icon-sm" disabled={i === 0} onClick={() => onMove(d.id, -1)} aria-label={t("upload.card.moveUp")}>
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      disabled={i === sku.designs.length - 1}
                      onClick={() => onMove(d.id, 1)}
                      aria-label={t("upload.card.moveDown")}
                    >
                      <ArrowDown />
                    </Button>
                    {!adding && sku.designs.length > 1 && (
                      <Button type="button" variant="outline" size="xs" onClick={() => onSplit(d.id)} title={t("upload.card.splitTitle")}>
                        <Scissors /> {t("upload.card.split")}
                      </Button>
                    )}
                    {!adding && skuTargets.length > 0 && (
                      <select
                        className={cn(selectCls, "h-6 w-32 text-xs")}
                        value=""
                        onChange={(e) => e.target.value && onMoveDesignToSku(d.id, e.target.value)}
                        aria-label={t("upload.card.moveToSkuAria", { n })}
                        title={t("upload.card.moveToSkuTitle")}
                      >
                        <option value="">{t("upload.card.moveToSku")}</option>
                        {skuTargets.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => onRemoveDesign(d.id)}
                      aria-label={t("upload.card.removeDesign")}
                      title={t("upload.card.removeDesign")}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                <ul className="space-y-1">
                  {allFiles(d).map(({ role, f }) => (
                    <li key={f.id} className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="outline" className="font-normal">
                        {t(roleKey(role))}
                      </Badge>
                      {code && (
                        <span className="font-mono" title={t("upload.card.estimatedFileName")}>
                          {designFileName(code, n, role, f.handle.ext)}
                          {!adding && <span className="font-sans text-muted-foreground"> · {t("upload.estimated")}</span>}
                        </span>
                      )}
                      <span className="max-w-[16rem] truncate text-muted-foreground" title={f.name}>
                        {f.name}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{fmtMB(f.handle.file.size)}</span>
                      <FileChecks
                        check={checks.get(f.id)}
                        issues={fileIssues(role, f.handle.mime, f.handle.file.size, checks.get(f.id))}
                        trim={trimOffer(f.handle.mime, checks.get(f.id))}
                        trimOn={!trimOff.has(f.id)}
                        onTrim={(on) => onTrim(f.id, on)}
                        dup={dupReport.get(f.id)}
                        onAllowDup={() => onAllowDup(f.id)}
                        onSkipDup={() => onSkipDup(d.id, role)}
                      />
                      {(() => {
                        const targets = moveTargets(d.id, role);
                        return (
                          targets.length > 0 && (
                            <select
                              className={cn(selectCls, "h-6 w-28 text-xs")}
                              value=""
                              onChange={(e) => e.target.value && onMoveFile(f.id, d.id, role, e.target.value)}
                              aria-label={t("upload.card.moveFileAria", { name: f.name })}
                              title={role === "front" ? t("upload.card.mergeFrontTitle") : t("upload.card.moveFileTitle")}
                            >
                              <option value="">{role === "front" ? t("upload.card.mergeInto") : t("upload.card.moveInto")}</option>
                              {targets.map((t) => (
                                <option key={t.value} value={t.value}>
                                  {t.label}
                                </option>
                              ))}
                            </select>
                          )
                        );
                      })()}
                      {role !== "front" && (
                        <Button type="button" variant="outline" size="xs" onClick={() => onDetachFile(d.id, role, f.id)} title={t("upload.card.detachTitle")}>
                          <Scissors /> {t("upload.card.detach")}
                        </Button>
                      )}
                      {role !== "front" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => onRemoveFile(d.id, role)}
                          aria-label={t("upload.card.removeRoleFile", { role: t(roleKey(role)) })}
                        >
                          <X />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  {EXTRA_ROLES
                    .filter((r) => d[r] === null)
                    .map((r) => (
                      <label
                        key={r}
                        className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-input px-2 text-xs hover:bg-muted"
                      >
                        <Paperclip className="size-3" /> {t("upload.card.addRoleFile", { role: t(roleKey(r)) })}
                        <input
                          type="file"
                          hidden
                          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                          aria-label={t("upload.card.roleFileAria", { n, role: t(roleKey(r)) })}
                          onChange={(e) => {
                            onAttach(d.id, r, Array.from(e.target.files ?? []));
                            e.target.value = "";
                          }}
                        />
                      </label>
                    ))}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {errors.length > 0 && (
        <ul className="space-y-0.5 text-sm text-destructive">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function skuStatus(g: RunSku, t: TFunction): { label: string; tone: "muted" | "busy" | "ok" | "bad" } {
  const files = g.designs.flatMap((d) => d.files);
  if (g.error) return { label: t("upload.run.error"), tone: "bad" };
  if (files.every((f) => f.status === "done")) return { label: t("upload.run.done"), tone: "ok" };
  if (files.some((f) => f.status === "uploading")) return { label: t("upload.run.uploading"), tone: "busy" };
  if (files.some((f) => f.status === "failed") && !files.some((f) => f.status === "pending")) return { label: t("upload.run.error"), tone: "bad" };
  return { label: t("upload.run.waiting"), tone: "muted" };
}

function RunView({
  run,
  phase,
  sections,
  addTo,
  onRetry,
  onReset,
  busy,
  continueHref,
}: {
  run: RunSku[];
  phase: "uploading" | "done" | "edit";
  sections: Map<string, UploadSection>;
  addTo?: AddTarget;
  onRetry: (f: RunFile) => void;
  onReset: () => void;
  busy: boolean;
  continueHref?: (sectionId: string, skuIds: string[]) => string;
}) {
  const t = useT();
  const files = run.flatMap((g) => g.designs.flatMap((d) => d.files));
  const doneFiles = files.filter((f) => f.status === "done").length;
  const failedFiles = files.filter((f) => f.status === "failed").length;
  const doneSkus = run.filter((g) => skuStatus(g, t).tone === "ok").length;
  const designTotal = run.reduce((n, g) => n + g.designs.length, 0);
  const totalBytes = files.reduce((n, f) => n + f.file.size, 0);
  const loadedBytes = files.reduce((n, f) => n + (f.status === "done" ? f.file.size : f.loaded), 0);
  const pct = totalBytes ? Math.round((loadedBytes / totalBytes) * 100) : 0;

  const bySection = new Map<string, RunSku[]>();
  for (const g of run) if (g.skuId && g.code) bySection.set(g.sectionId, [...(bySection.get(g.sectionId) ?? []), g]);

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium tabular-nums">
            {t("upload.run.summary", { done: doneFiles, files: files.length, designs: designTotal, skusDone: doneSkus, skus: run.length })}
            {failedFiles > 0 && <span className="text-destructive"> · {t("upload.run.errorsN", { count: failedFiles })}</span>}
          </span>
          <span className="tabular-nums text-muted-foreground">
            {phase === "uploading" ? t("upload.run.uploadingKeepOpen") : t("upload.run.completed")} · %{pct}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="space-y-2">
        {run.map((g) => {
          const st = skuStatus(g, t);
          return (
            <div key={g.id} className="rounded-xl border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-medium">{g.code ?? "SKU"}</span>
                <span className="text-xs text-muted-foreground">
                  {t("upload.designsCount", { count: g.designs.length })} · {addTo ? addTo.sectionName : sections.get(g.sectionId)?.name}
                </span>
                <Badge variant={st.tone === "bad" ? "destructive" : st.tone === "ok" ? "default" : "secondary"} className="ml-auto">
                  {st.tone === "busy" && <Loader2 className="animate-spin" />}
                  {st.tone === "ok" && <CheckCircle2 />}
                  {st.label}
                </Badge>
              </div>
              {g.error && <p className="mt-1 text-sm text-destructive">{g.error}</p>}
              <ul className="mt-2 space-y-1.5">
                {g.designs.flatMap((d) =>
                  d.files.map((f) => {
                    const fp = f.status === "done" ? 100 : Math.round((f.loaded / Math.max(f.file.size, 1)) * 100);
                    return (
                      <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <Badge variant="outline" className="font-normal">
                          {t(roleKey(f.role))}
                        </Badge>
                        <span className="min-w-0 max-w-[18rem] truncate font-mono text-xs" title={f.name}>
                          {f.name}
                        </span>
                        <div className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn("h-full transition-[width]", f.status === "failed" ? "bg-destructive" : "bg-primary")}
                            style={{ width: `${f.status === "failed" ? 100 : fp}%` }}
                          />
                        </div>
                        <span className="w-24 text-right text-xs tabular-nums text-muted-foreground">
                          {f.status === "done" ? t("upload.run.done") : f.status === "uploading" ? `%${fp}` : f.status === "failed" ? t("upload.run.error") : t("upload.run.waiting")}
                        </span>
                        {f.status === "failed" && f.skuFileId && (
                          <Button type="button" size="xs" variant="outline" onClick={() => onRetry(f)}>
                            <RotateCw /> {t("upload.run.retry")}
                          </Button>
                        )}
                        {f.status === "failed" && f.error && <span className="basis-full pl-1 text-xs text-destructive">{f.error}</span>}
                      </li>
                    );
                  }),
                )}
              </ul>
            </div>
          );
        })}
      </div>

      {phase === "done" && (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <h2 className="font-semibold">{t("upload.run.summaryTitle")}</h2>
          {bySection.size === 0 ? (
            <p className="text-sm text-muted-foreground">{t("upload.run.noSkus")}</p>
          ) : (
            [...bySection].map(([sid, list]) => (
              <div key={sid} className="space-y-1">
                <Link href={`/bolumler/${sid}`} className="text-sm font-medium underline-offset-4 hover:underline">
                  {addTo ? addTo.sectionName : (sections.get(sid)?.name ?? t("upload.run.sectionFallback"))}
                </Link>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((g) => (
                    <Link key={g.id} href={`/bolumler/${sid}/sku/${g.skuId}`}>
                      <Badge variant="outline" className="font-mono font-normal">
                        {g.code} · {t("upload.designsCount", { count: g.designs.length })}
                      </Badge>
                    </Link>
                  ))}
                </div>
                {(() => {
                  const okIds = list.filter((g) => skuStatus(g, t).tone === "ok" && g.skuId).map((g) => g.skuId!);
                  return (
                    okIds.length > 0 && (
                      <Link href={continueHref ? continueHref(sid, okIds) : mockupHref(sid, okIds)} className={buttonVariants({ variant: "default", size: "sm" })} data-testid="to-mockup">
                        <Layers /> {continueHref ? t("upload.run.continueMockup", { count: okIds.length }) : t("upload.run.toMockup", { count: okIds.length })}
                      </Link>
                    )
                  );
                })()}
              </div>
            ))
          )}
          {failedFiles > 0 && (
            <p className="text-sm text-destructive">
              {t("upload.run.failedHint", { count: failedFiles })}
            </p>
          )}
          <Button type="button" onClick={onReset} disabled={busy}>
            {addTo ? t("upload.run.addMore") : t("upload.run.newUpload")}
          </Button>
        </div>
      )}
    </div>
  );
}
