"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ImageOff, Loader2, RotateCw, Trash2, Upload, X } from "lucide-react";
import {
  completeFileAction,
  failFileAction,
  prepareUploadAction,
  retryFileAction,
} from "@/app/(dashboard)/tasarim-yukle/actions";
import { INK_TONE_OPTIONS } from "@/components/skus/sku-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "cn";
import type { InkTone } from "@/lib/profiles/types";
import { formatSkuCode } from "@/lib/sections/code";
import { FILE_ROLES, FILE_ROLE_LABELS, type FileRole } from "@/lib/sections/types";
import { putFile, runPool } from "@/lib/uploads/browser";
import { displayNameForKey, groupFileNames, parseFileName, resolveRole } from "@/lib/uploads/grouping";
import {
  MAX_FILES_PER_BATCH,
  MAX_FILES_PER_GROUP,
  MAX_FILE_BYTES,
  MAX_GROUPS_PER_CALL,
  UPLOAD_EXTENSIONS,
  UPLOAD_MIME_TYPES,
} from "@/lib/uploads/types";

export type UploadSection = { id: string; name: string; code: string; nextSkuNumber: number };

type Mime = (typeof UPLOAD_MIME_TYPES)[number];
type DFile = { id: string; file: File; mime: Mime; role: FileRole; warning?: string; url: string };
type DGroup = {
  id: string;
  key: string;
  displayName: string;
  sectionId: string;
  sectionTouched: boolean;
  inkTone: InkTone;
  toneTouched: boolean;
  files: DFile[];
};

type RunFile = {
  id: string;
  name: string;
  role: FileRole;
  mime: Mime;
  file: File;
  skuFileId: string | null;
  status: "pending" | "uploading" | "done" | "failed";
  loaded: number;
  error?: string;
};
type RunGroup = {
  id: string;
  displayName: string;
  sectionId: string;
  skuId: string | null;
  code: string | null;
  error?: string;
  files: RunFile[];
};

const MB = 1024 * 1024;
const fmtMB = (b: number) => `${(b / MB).toFixed(b < 10 * MB ? 2 : 1)} MB`;
const CONCURRENCY = 3;

function extOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1].toLowerCase() : "";
}

function mimeFor(file: File): Mime | null {
  const ext = extOf(file.name);
  if (!(UPLOAD_EXTENSIONS as readonly string[]).includes(ext)) return null;
  const byExt: Mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  if (file.type && (UPLOAD_MIME_TYPES as readonly string[]).includes(file.type)) return file.type as Mime;
  return file.type ? null : byExt;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const selectCls =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

function ToneControl({
  value,
  onChange,
  disabled,
  label,
}: {
  value: InkTone;
  onChange: (v: InkTone) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5">
      {INK_TONE_OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md px-2 py-1 text-xs leading-tight font-medium whitespace-nowrap transition-colors disabled:opacity-50",
            value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function UploadClient({
  sections,
  driveConnected,
}: {
  sections: UploadSection[];
  driveConnected: boolean;
}) {
  const canUpload = driveConnected && sections.length > 0;
  const [groups, setGroups] = useState<DGroup[]>([]);
  const [defaultSectionId, setDefaultSectionId] = useState<string>(sections[0]?.id ?? "");
  const [defaultTone, setDefaultTone] = useState<InkTone>("any");
  const [phase, setPhase] = useState<"edit" | "uploading" | "done">("edit");
  const [run, setRun] = useState<RunGroup[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const idCounter = useRef(0);
  const urls = useRef(new Set<string>());
  const nextId = useCallback((p: string) => `${p}${++idCounter.current}`, []);

  // Nesne URL'leri bileşen kapanırken serbest bırakılır.
  useEffect(() => {
    const set = urls.current;
    return () => {
      for (const u of set) URL.revokeObjectURL(u);
      set.clear();
    };
  }, []);

  const busy = phase === "uploading" || run.some((g) => g.files.some((f) => f.status === "uploading"));
  useEffect(() => {
    if (!busy) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [busy]);

  const revoke = useCallback((url: string) => {
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  }, []);

  // --- Dosya ekleme ---------------------------------------------------------------------

  function addFiles(list: File[]) {
    if (!canUpload || phase !== "edit" || list.length === 0) return;
    const existing = groups.reduce((n, g) => n + g.files.length, 0);
    const accepted: { file: File; mime: Mime }[] = [];
    let rejected = 0;
    for (const file of list) {
      const mime = mimeFor(file);
      if (!mime) {
        toast.error(`"${file.name}" desteklenmiyor (yalnızca PNG, JPG, WEBP).`);
        rejected++;
      } else if (file.size > MAX_FILE_BYTES) {
        toast.error(`"${file.name}" 100 MB sınırını aşıyor.`);
        rejected++;
      } else if (file.size === 0) {
        toast.error(`"${file.name}" boş.`);
        rejected++;
      } else {
        accepted.push({ file, mime });
      }
    }
    const room = MAX_FILES_PER_BATCH - existing;
    if (accepted.length > room) {
      toast.error(`Bir seferde en fazla ${MAX_FILES_PER_BATCH} dosya eklenebilir; ${accepted.length - Math.max(room, 0)} dosya alınmadı.`);
      accepted.length = Math.max(room, 0);
    }
    if (accepted.length === 0) return;

    const grouped = groupFileNames(accepted.map((a) => a.file.name));
    const made = grouped.map((g) => ({
      key: g.key,
      displayName: g.displayName,
      files: g.files.map((f): DFile => {
        const a = accepted[f.index];
        const url = URL.createObjectURL(a.file);
        urls.current.add(url);
        return { id: nextId("f"), file: a.file, mime: a.mime, role: f.role, warning: f.warning, url };
      }),
    }));
    const newIds = made.map(() => nextId("g"));

    setGroups((prev) => {
      const next = prev.map((g) => ({ ...g, files: [...g.files] }));
      made.forEach((m, i) => {
        const target = next.find((g) => g.key === m.key);
        if (target) {
          for (const f of m.files) {
            const taken = new Set(target.files.map((x) => x.role));
            const r = resolveRole(parseFileName(f.file.name).role, taken);
            target.files.push({ ...f, role: r.role, warning: r.warning });
          }
        } else {
          next.push({
            id: newIds[i],
            key: m.key,
            displayName: m.displayName,
            sectionId: defaultSectionId,
            sectionTouched: false,
            inkTone: defaultTone,
            toneTouched: false,
            files: m.files,
          });
        }
      });
      return next;
    });
    if (rejected > 0) toast.message(`${accepted.length} dosya eklendi, ${rejected} dosya reddedildi.`);
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    addFiles(Array.from(e.target.files ?? []));
    e.target.value = "";
  }

  // --- Düzenleme --------------------------------------------------------------------------

  const patchGroup = (id: string, patch: Partial<DGroup>) =>
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));

  function changeDefaultSection(id: string) {
    setDefaultSectionId(id);
    setGroups((prev) => prev.map((g) => (g.sectionTouched ? g : { ...g, sectionId: id })));
  }

  function changeDefaultTone(tone: InkTone) {
    setDefaultTone(tone);
    setGroups((prev) => prev.map((g) => (g.toneTouched ? g : { ...g, inkTone: tone })));
  }

  function setRole(groupId: string, fileId: string, role: FileRole) {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId ? { ...g, files: g.files.map((f) => (f.id === fileId ? { ...f, role, warning: undefined } : f)) } : g,
      ),
    );
  }

  function removeFile(groupId: string, fileId: string) {
    setGroups((prev) =>
      prev
        .map((g) => {
          if (g.id !== groupId) return g;
          const f = g.files.find((x) => x.id === fileId);
          if (f) revoke(f.url);
          return { ...g, files: g.files.filter((x) => x.id !== fileId) };
        })
        .filter((g) => g.files.length > 0),
    );
  }

  function removeGroup(groupId: string) {
    setGroups((prev) => {
      prev.find((g) => g.id === groupId)?.files.forEach((f) => revoke(f.url));
      return prev.filter((g) => g.id !== groupId);
    });
  }

  function moveFile(fromId: string, fileId: string, target: string) {
    const newId = nextId("g");
    setGroups((prev) => {
      const from = prev.find((g) => g.id === fromId);
      const file = from?.files.find((f) => f.id === fileId);
      if (!from || !file || target === fromId) return prev;
      const moved = { ...file, warning: undefined };
      let next = prev.map((g) => (g.id === fromId ? { ...g, files: g.files.filter((f) => f.id !== fileId) } : g));
      if (target === "new") {
        const base = parseFileName(file.file.name).key || file.file.name;
        next.push({
          id: newId,
          key: `${base}#${newId}`,
          displayName: displayNameForKey(base),
          sectionId: from.sectionId,
          sectionTouched: from.sectionTouched,
          inkTone: from.inkTone,
          toneTouched: from.toneTouched,
          files: [moved],
        });
      } else {
        next = next.map((g) => (g.id === target ? { ...g, files: [...g.files, moved] } : g));
      }
      return next.filter((g) => g.files.length > 0);
    });
  }

  // --- Doğrulama ve SKU kodu önizlemesi ----------------------------------------------------

  const sectionById = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);

  const estimates = useMemo(() => {
    const counters = new Map<string, number>();
    const codes = new Map<string, string>();
    const ranges = new Map<string, { first: string; last: string; count: number }>();
    for (const g of groups) {
      const s = sectionById.get(g.sectionId);
      if (!s) continue;
      const n = counters.get(s.id) ?? s.nextSkuNumber;
      counters.set(s.id, n + 1);
      const code = formatSkuCode(s.code, n);
      codes.set(g.id, code);
      const r = ranges.get(s.id);
      ranges.set(s.id, { first: r?.first ?? code, last: code, count: (r?.count ?? 0) + 1 });
    }
    return { codes, ranges };
  }, [groups, sectionById]);

  const errors = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const g of groups) {
      const errs: string[] = [];
      if (!g.sectionId || !sectionById.has(g.sectionId)) errs.push("Bölüm seçilmeli.");
      if (!g.displayName.trim()) errs.push("Tasarım adı boş olamaz.");
      if (g.files.length === 0) errs.push("En az bir dosya olmalı.");
      if (g.files.length > MAX_FILES_PER_GROUP) errs.push(`En fazla ${MAX_FILES_PER_GROUP} dosya olabilir.`);
      for (const role of ["front", "back", "sleeve"] as const) {
        if (g.files.filter((f) => f.role === role).length > 1) {
          errs.push(`Birden fazla ${FILE_ROLE_LABELS[role]} dosyası var; en fazla bir tane olabilir.`);
        }
      }
      if (errs.length) out.set(g.id, errs);
    }
    return out;
  }, [groups, sectionById]);

  const totalFiles = groups.reduce((n, g) => n + g.files.length, 0);
  const totalBytes = groups.reduce((n, g) => n + g.files.reduce((m, f) => m + f.file.size, 0), 0);

  // --- Yükleme ------------------------------------------------------------------------------

  const patchFile = useCallback((groupId: string, fileId: string, patch: Partial<RunFile>) => {
    setRun((prev) =>
      prev.map((g) =>
        g.id === groupId ? { ...g, files: g.files.map((f) => (f.id === fileId ? { ...f, ...patch } : f)) } : g,
      ),
    );
  }, []);

  const uploadOne = useCallback(
    async (groupId: string, f: RunFile, uploadUrl: string) => {
      if (!f.skuFileId) return;
      patchFile(groupId, f.id, { status: "uploading", loaded: 0, error: undefined });
      let lastPct = -1;
      try {
        const { id } = await putFile(uploadUrl, f.file, f.mime, (loaded, total) => {
          const pct = Math.floor((loaded / Math.max(total, 1)) * 100);
          if (pct !== lastPct) {
            lastPct = pct;
            patchFile(groupId, f.id, { loaded });
          }
        });
        const res = await completeFileAction({ skuFileId: f.skuFileId, driveFileId: id });
        if (!res.ok) throw Object.assign(new Error(res.error), { reported: true });
        patchFile(groupId, f.id, { status: "done", loaded: f.file.size, error: undefined });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Yükleme başarısız.";
        if (!(err as { reported?: boolean }).reported) {
          await failFileAction(f.skuFileId, msg).catch(() => undefined);
        }
        patchFile(groupId, f.id, { status: "failed", error: msg });
      }
    },
    [patchFile],
  );

  async function startUpload() {
    if (!canUpload || errors.size > 0 || groups.length === 0 || phase !== "edit") return;
    const snapshot = groups;
    setRun(
      snapshot.map((g) => ({
        id: g.id,
        displayName: g.displayName.trim(),
        sectionId: g.sectionId,
        skuId: null,
        code: null,
        files: g.files.map((f) => ({
          id: f.id,
          name: f.file.name,
          role: f.role,
          mime: f.mime,
          file: f.file,
          skuFileId: null,
          status: "pending" as const,
          loaded: 0,
        })),
      })),
    );
    setPhase("uploading");

    for (const batch of chunk(snapshot, MAX_GROUPS_PER_CALL)) {
      let res;
      try {
        res = await prepareUploadAction({
          origin: window.location.origin,
          groups: batch.map((g) => ({
            clientKey: g.id,
            sectionId: g.sectionId,
            displayName: g.displayName.trim(),
            inkTone: g.inkTone,
            files: g.files.map((f) => ({
              clientKey: f.id,
              name: f.file.name,
              role: f.role,
              mimeType: f.mime,
              size: f.file.size,
            })),
          })),
        });
      } catch {
        res = { ok: false as const, error: "Sunucuya ulaşılamadı." };
      }

      if (!res.ok) {
        const batchIds = new Set(batch.map((g) => g.id));
        setRun((prev) =>
          prev.map((g) =>
            batchIds.has(g.id)
              ? { ...g, error: res.error, files: g.files.map((f) => ({ ...f, status: "failed" as const, error: res.error })) }
              : g,
          ),
        );
        continue;
      }

      const tasks: { groupId: string; file: RunFile; url: string }[] = [];
      const prepared = new Map(res.data.skus.map((s) => [s.clientKey, s]));
      setRun((prev) =>
        prev.map((g) => {
          const s = prepared.get(g.id);
          if (!s) return g;
          const byKey = new Map(s.files.map((f) => [f.clientKey, f]));
          return {
            ...g,
            skuId: s.skuId,
            code: s.code,
            error: s.error,
            files: g.files.map((f) => {
              const p = byKey.get(f.id);
              if (!p) return s.error ? { ...f, status: "failed" as const, error: s.error } : f;
              if (p.error || !p.uploadUrl) return { ...f, skuFileId: p.skuFileId, status: "failed" as const, error: p.error ?? "Yükleme adresi alınamadı." };
              return { ...f, skuFileId: p.skuFileId };
            }),
          };
        }),
      );
      for (const g of batch) {
        const s = prepared.get(g.id);
        if (!s) continue;
        const runGroupFiles = g.files;
        for (const p of s.files) {
          const df = runGroupFiles.find((f) => f.id === p.clientKey);
          if (!df || !p.uploadUrl || !p.skuFileId) continue;
          tasks.push({
            groupId: g.id,
            url: p.uploadUrl,
            file: {
              id: df.id,
              name: df.file.name,
              role: df.role,
              mime: df.mime,
              file: df.file,
              skuFileId: p.skuFileId,
              status: "pending",
              loaded: 0,
            },
          });
        }
      }
      await runPool(tasks, CONCURRENCY, (t) => uploadOne(t.groupId, t.file, t.url));
    }
    setPhase("done");
  }

  async function retry(groupId: string, f: RunFile) {
    if (!f.skuFileId) return;
    patchFile(groupId, f.id, { status: "uploading", loaded: 0, error: undefined });
    const res = await retryFileAction(f.skuFileId);
    if (!res.ok) {
      patchFile(groupId, f.id, { status: "failed", error: res.error });
      return;
    }
    await uploadOne(groupId, f, res.data.uploadUrl);
  }

  function reset() {
    for (const u of urls.current) URL.revokeObjectURL(u);
    urls.current.clear();
    setGroups([]);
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
            Google Drive bağlı değil; yükleme kapalı. Dosyaların Drive&apos;a gidebilmesi için{" "}
            <Link href="/settings" className="font-medium underline underline-offset-4">
              Ayarlar
            </Link>
            &apos;dan bağlanın.
          </p>
        </div>
      )}
      {sections.length === 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <p>
            Henüz Bölüm yok; yükleme kapalı. Önce{" "}
            <Link href="/bolumler" className="font-medium underline underline-offset-4">
              Bölümler
            </Link>{" "}
            sayfasından bir Bölüm oluşturun.
          </p>
        </div>
      )}
    </>
  );

  if (phase !== "edit") {
    return (
      <div className="space-y-4">
        {notices}
        <RunView run={run} phase={phase} sections={sectionById} onRetry={retry} onReset={reset} busy={busy} />
      </div>
    );
  }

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
          addFiles(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 text-center transition-colors",
          dragging ? "border-primary bg-primary/5" : "border-border",
          !canUpload && "opacity-60",
        )}
      >
        <Upload className="size-8 text-muted-foreground" />
        <div>
          <p className="font-medium">Tasarım dosyalarını buraya bırakın</p>
          <p className="text-sm text-muted-foreground">
            PNG, JPG veya WEBP · en fazla 100 MB · bir seferde {MAX_FILES_PER_BATCH} dosya. Dosya adları
            (<span className="font-mono">kedi_front.png</span>, <span className="font-mono">kedi_back.png</span>,{" "}
            <span className="font-mono">kedi_kol.png</span>) otomatik gruplanır.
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
        <Button type="button" disabled={!canUpload} onClick={() => inputRef.current?.click()}>
          Dosya seç
        </Button>
      </div>

      {groups.length > 0 && (
        <>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-xl border bg-card p-4">
            <label className="space-y-1 text-sm">
              <span className="block text-xs font-medium text-muted-foreground">Tüm SKU&apos;lar için Bölüm</span>
              <select
                className={cn(selectCls, "w-52")}
                value={defaultSectionId}
                onChange={(e) => changeDefaultSection(e.target.value)}
                aria-label="Tüm SKU'lar için Bölüm"
              >
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </label>
            <div className="space-y-1">
              <span className="block text-xs font-medium text-muted-foreground">Mürekkep tonu</span>
              <ToneControl value={defaultTone} onChange={changeDefaultTone} label="Varsayılan mürekkep tonu" />
            </div>
            <p className="ml-auto text-sm tabular-nums text-muted-foreground">
              {groups.length} SKU · {totalFiles} dosya · toplam {fmtMB(totalBytes)}
            </p>
          </div>

          {estimates.ranges.size > 0 && (
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              {[...estimates.ranges].map(([sid, r]) => (
                <Badge key={sid} variant="outline" className="font-normal">
                  {sectionById.get(sid)?.name}:{" "}
                  <span className="font-mono">{r.count === 1 ? r.first : `${r.first} – ${r.last}`}</span> · tahmini
                </Badge>
              ))}
            </div>
          )}

          <div className="space-y-3">
            {groups.map((g, i) => (
              <GroupRow
                key={g.id}
                group={g}
                index={i}
                others={groups.filter((x) => x.id !== g.id)}
                sections={sections}
                code={estimates.codes.get(g.id)}
                errors={errors.get(g.id) ?? []}
                onName={(v) => patchGroup(g.id, { displayName: v })}
                onSection={(v) => patchGroup(g.id, { sectionId: v, sectionTouched: true })}
                onTone={(v) => patchGroup(g.id, { inkTone: v, toneTouched: true })}
                onRole={(fid, role) => setRole(g.id, fid, role)}
                onMove={(fid, target) => moveFile(g.id, fid, target)}
                onRemoveFile={(fid) => removeFile(g.id, fid)}
                onRemoveGroup={() => removeGroup(g.id)}
              />
            ))}
          </div>

          <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-xl border bg-background/95 p-3 backdrop-blur">
            <Button type="button" onClick={startUpload} disabled={errors.size > 0 || !canUpload}>
              <Upload /> {groups.length} SKU · {totalFiles} dosyayı Drive&apos;a yükle
            </Button>
            <Button type="button" variant="ghost" onClick={reset}>
              Temizle
            </Button>
            {errors.size > 0 && (
              <p className="text-sm text-destructive">{errors.size} SKU&apos;da düzeltilmesi gereken hata var.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function GroupRow({
  group,
  index,
  others,
  sections,
  code,
  errors,
  onName,
  onSection,
  onTone,
  onRole,
  onMove,
  onRemoveFile,
  onRemoveGroup,
}: {
  group: DGroup;
  index: number;
  others: DGroup[];
  sections: UploadSection[];
  code: string | undefined;
  errors: string[];
  onName: (v: string) => void;
  onSection: (v: string) => void;
  onTone: (v: InkTone) => void;
  onRole: (fileId: string, role: FileRole) => void;
  onMove: (fileId: string, target: string) => void;
  onRemoveFile: (fileId: string) => void;
  onRemoveGroup: () => void;
}) {
  const thumb = (group.files.find((f) => f.role === "front") ?? group.files[0])?.url;
  const [imgFailed, setImgFailed] = useState(false);
  return (
    <div className={cn("flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row", errors.length > 0 && "border-destructive/60")}>
      <div className="size-24 shrink-0 self-start overflow-hidden rounded-lg bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]">
        {thumb && !imgFailed ? (
          // eslint-disable-next-line @next/next/no-img-element -- yerel nesne URL'si
          <img src={thumb} alt={group.displayName} className="size-full object-contain" onError={() => setImgFailed(true)} />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageOff className="size-6" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-6 text-sm tabular-nums text-muted-foreground">{index + 1}.</span>
          <Input
            value={group.displayName}
            maxLength={200}
            onChange={(e) => onName(e.target.value)}
            className="w-56 max-w-full"
            aria-label="Tasarım adı"
          />
          <select
            className={cn(selectCls, "w-44", !group.sectionId && "border-destructive")}
            value={group.sectionId}
            onChange={(e) => onSection(e.target.value)}
            aria-label="Bölüm"
          >
            <option value="">Bölüm seç…</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <ToneControl value={group.inkTone} onChange={onTone} label="Mürekkep tonu" />
          {code && (
            <span className="font-mono text-xs text-muted-foreground" title="Numara yükleme anında ayrılır; bu nedenle tahminidir.">
              {code} <span className="font-sans">· tahmini</span>
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ml-auto text-muted-foreground hover:text-destructive"
            onClick={onRemoveGroup}
            aria-label="SKU'yu kaldır"
            title="SKU'yu kaldır"
          >
            <Trash2 />
          </Button>
        </div>

        <ul className="space-y-1.5">
          {group.files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-2 py-1.5 text-sm">
              <span className="min-w-0 max-w-[16rem] truncate font-mono text-xs" title={f.file.name}>
                {f.file.name}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">{fmtMB(f.file.size)}</span>
              <select
                className={cn(selectCls, "h-7 w-24")}
                value={f.role}
                onChange={(e) => onRole(f.id, e.target.value as FileRole)}
                aria-label={`${f.file.name} rolü`}
              >
                {FILE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {FILE_ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <select
                className={cn(selectCls, "h-7 w-36")}
                value=""
                onChange={(e) => e.target.value && onMove(f.id, e.target.value)}
                aria-label={`${f.file.name} başka SKU'ya taşı`}
              >
                <option value="">Başka SKU&apos;ya taşı…</option>
                <option value="new">Yeni SKU</option>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.displayName || "(adsız)"}
                  </option>
                ))}
              </select>
              {f.warning && (
                <span className="flex items-center gap-1 text-xs text-amber-600" title={f.warning}>
                  <AlertTriangle className="size-3.5" /> Aynı rol
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="ml-auto text-muted-foreground hover:text-destructive"
                onClick={() => onRemoveFile(f.id)}
                aria-label={`${f.file.name} dosyasını kaldır`}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>

        {errors.length > 0 && (
          <ul className="space-y-0.5 text-sm text-destructive">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function groupStatus(g: RunGroup): { label: string; tone: "muted" | "busy" | "ok" | "bad" } {
  if (g.error) return { label: "Hata", tone: "bad" };
  if (g.files.every((f) => f.status === "done")) return { label: "Tamam", tone: "ok" };
  if (g.files.some((f) => f.status === "uploading")) return { label: "Yükleniyor", tone: "busy" };
  if (g.files.some((f) => f.status === "failed") && !g.files.some((f) => f.status === "pending")) {
    return { label: "Hata", tone: "bad" };
  }
  return { label: "Bekliyor", tone: "muted" };
}

function RunView({
  run,
  phase,
  sections,
  onRetry,
  onReset,
  busy,
}: {
  run: RunGroup[];
  phase: "uploading" | "done" | "edit";
  sections: Map<string, UploadSection>;
  onRetry: (groupId: string, f: RunFile) => void;
  onReset: () => void;
  busy: boolean;
}) {
  const files = run.flatMap((g) => g.files);
  const doneFiles = files.filter((f) => f.status === "done").length;
  const failedFiles = files.filter((f) => f.status === "failed").length;
  const doneSkus = run.filter((g) => groupStatus(g).tone === "ok").length;
  const totalBytes = files.reduce((n, f) => n + f.file.size, 0);
  const loadedBytes = files.reduce((n, f) => n + (f.status === "done" ? f.file.size : f.loaded), 0);
  const pct = totalBytes ? Math.round((loadedBytes / totalBytes) * 100) : 0;

  const bySection = new Map<string, RunGroup[]>();
  for (const g of run) if (g.skuId && g.code) bySection.set(g.sectionId, [...(bySection.get(g.sectionId) ?? []), g]);

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium tabular-nums">
            {doneFiles}/{files.length} dosya · {doneSkus}/{run.length} SKU
            {failedFiles > 0 && <span className="text-destructive"> · {failedFiles} hata</span>}
          </span>
          <span className="tabular-nums text-muted-foreground">
            {phase === "uploading" ? "Yükleniyor — sayfayı kapatmayın" : "Tamamlandı"} · %{pct}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="space-y-2">
        {run.map((g) => {
          const st = groupStatus(g);
          return (
            <div key={g.id} className="rounded-xl border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{g.displayName}</span>
                {g.code && <span className="font-mono text-xs text-muted-foreground">{g.code}</span>}
                <span className="text-xs text-muted-foreground">{sections.get(g.sectionId)?.name}</span>
                <Badge
                  variant={st.tone === "bad" ? "destructive" : st.tone === "ok" ? "default" : "secondary"}
                  className="ml-auto"
                >
                  {st.tone === "busy" && <Loader2 className="animate-spin" />}
                  {st.tone === "ok" && <CheckCircle2 />}
                  {st.label}
                </Badge>
              </div>
              {g.error && <p className="mt-1 text-sm text-destructive">{g.error}</p>}
              <ul className="mt-2 space-y-1.5">
                {g.files.map((f) => {
                  const fp = f.status === "done" ? 100 : Math.round((f.loaded / Math.max(f.file.size, 1)) * 100);
                  return (
                    <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge variant="outline" className="font-normal">
                        {FILE_ROLE_LABELS[f.role]}
                      </Badge>
                      <span className="min-w-0 max-w-[16rem] truncate font-mono text-xs" title={f.name}>
                        {f.name}
                      </span>
                      <div className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn("h-full transition-[width]", f.status === "failed" ? "bg-destructive" : "bg-primary")}
                          style={{ width: `${f.status === "failed" ? 100 : fp}%` }}
                        />
                      </div>
                      <span className="w-24 text-right text-xs tabular-nums text-muted-foreground">
                        {f.status === "done" ? "Tamam" : f.status === "uploading" ? `%${fp}` : f.status === "failed" ? "Hata" : "Bekliyor"}
                      </span>
                      {f.status === "failed" && f.skuFileId && (
                        <Button type="button" size="xs" variant="outline" onClick={() => onRetry(g.id, f)}>
                          <RotateCw /> Tekrar dene
                        </Button>
                      )}
                      {f.status === "failed" && f.error && (
                        <span className="basis-full pl-1 text-xs text-destructive">{f.error}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>

      {phase === "done" && (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Özet</h2>
          {bySection.size === 0 ? (
            <p className="text-sm text-muted-foreground">Hiç SKU oluşturulamadı.</p>
          ) : (
            [...bySection].map(([sid, list]) => (
              <div key={sid} className="space-y-1">
                <Link href={`/bolumler/${sid}`} className="text-sm font-medium underline-offset-4 hover:underline">
                  {sections.get(sid)?.name ?? "Bölüm"}
                </Link>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((g) => (
                    <Badge key={g.id} variant="outline" className="font-mono font-normal">
                      {g.code}
                    </Badge>
                  ))}
                </div>
              </div>
            ))
          )}
          {failedFiles > 0 && (
            <p className="text-sm text-destructive">
              {failedFiles} dosya yüklenemedi. Yukarıdan &quot;Tekrar dene&quot; ile yeniden deneyebilir ya da Bölüm sayfasından taslak SKU&apos;yu silebilirsiniz.
            </p>
          )}
          <Button type="button" onClick={onReset} disabled={busy}>
            Yeni yükleme
          </Button>
        </div>
      )}
    </div>
  );
}
