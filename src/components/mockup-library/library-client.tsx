"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, FolderOpen, ImagePlus, Loader2, Pencil, RefreshCw, Trash2, Upload } from "lucide-react";
import {
  completeLibraryUploadAction,
  failLibraryUploadAction,
  prepareLibraryUploadAction,
  refreshLibraryAction,
  retryLibraryUploadAction,
} from "@/app/(dashboard)/bos-mockuplar/actions";
import { DeleteDialog, type DeleteTarget } from "@/components/trash/delete-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { valueLabelKey } from "@/lib/mockups/placements";
import { useValueLabel } from "@/lib/mockups/use-value-label";
import { checkFile, guessMime, mediaThumbUrl, readImageSize, PREVIEW_PX } from "@/lib/profile-media/client";
import { putFile } from "@/lib/uploads/browser";
import { EMPTY_FILTERS, filterMockups, type LibraryFilters, type LibraryMockupDTO, type LibraryState } from "@/lib/mockup-library/types";
import { cn } from "@/lib/utils";
import { ShadeDot } from "./colors-panel";
import { DriveImportLibrary } from "./drive-import-library";
import { MockupEditDialog } from "./mockup-edit-dialog";
import { EMPTY_FIELDS, MockupFields, type MockupFieldsValue, type MockupFormOptions } from "./mockup-fields";

type Upload = { key: string; name: string; pct: number; phase: "preparing" | "uploading" | "verifying" | "error"; error?: string; canRetry?: boolean };
let seq = 0;

function StatusBadge({ status, driveMissing }: { status: string; driveMissing?: boolean }) {
  const t = useT();
  if (status === "uploaded") return null;
  return (
    <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
      {driveMissing ? t("mlib.client.statusDriveMissing") : status === "pending" ? t("mlib.client.statusPending") : t("mlib.client.statusFailed")}
    </span>
  );
}

function Badges({ m, modelLabel }: { m: LibraryMockupDTO; modelLabel: (id: string) => string }) {
  const t = useT();
  const label = (v: string) => {
    const k = valueLabelKey(v);
    return k ? t(k as TranslationKey) : v;
  };
  const items: { t: string; kind: string }[] = [
    ...(m.modelIds.length
      ? m.modelIds.map((id) => ({ t: modelLabel(id), kind: t("mlib.fields.models") }))
      : m.garmentType
        ? [{ t: m.garmentType, kind: t("mlib.client.kindGarment") }]
        : []),
    ...(m.ageGroup ? [{ t: t(`ctlg.age.${m.ageGroup as "adult" | "youth" | "baby"}`), kind: t("ctlg.model.ageGroup") }] : []),
    ...(m.angle ? [{ t: t(`ctlg.angle.${m.angle}` as TranslationKey), kind: t("ctlg.model.angleLabel") }] : []),
    ...m.categories.map((c) => ({ t: c, kind: t("ctlg.mock.category") })),
    ...m.themes.map((c) => ({ t: c, kind: t("ctlg.mock.theme") })),
    ...m.genders.map((g) => ({ t: label(g), kind: t("mlib.client.kindGender") })),
    ...m.placements.map((p) => ({ t: label(p), kind: t("mlib.client.kindPlacement") })),
    ...m.views.map((v) => ({ t: v, kind: t("mlib.client.kindView") })),
    ...(m.viewNote ? [{ t: m.viewNote, kind: t("mlib.client.kindNote") }] : []),
  ];
  if (items.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((b, i) => (
        <span key={`${b.kind}-${b.t}-${i}`} title={b.kind} className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
          {b.t}
        </span>
      ))}
    </span>
  );
}

function Thumb({ m }: { m: Pick<LibraryMockupDTO, "id" | "status" | "fileName"> }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="flex aspect-square items-center justify-center overflow-hidden rounded-md bg-muted">
      {m.status === "uploaded" && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaThumbUrl(m.id, PREVIEW_PX)} alt={m.fileName} loading="lazy" className="size-full object-contain" onError={() => setBroken(true)} />
      ) : (
        <ImagePlus className="size-6 text-muted-foreground" />
      )}
    </div>
  );
}

type GroupBy = "model" | "category" | "color";
const GROUP_BYS: GroupBy[] = ["model", "category", "color"];
const NONE_GROUP = "__none__";
type MockupGroup = { key: string; label: string; items: LibraryMockupDTO[] };

/** Mockup'lari secilen alana gore gruplar (Bolumler sayfasindaki gibi kartlar icin). Bir mockup birden cok kategoride olabilir. */
function groupMockups(list: readonly LibraryMockupDTO[], by: GroupBy, labelOf: (by: GroupBy, key: string) => string): MockupGroup[] {
  const map = new Map<string, LibraryMockupDTO[]>();
  const add = (k: string, m: LibraryMockupDTO) => map.set(k, [...(map.get(k) ?? []), m]);
  for (const m of list) {
    const keys = by === "model" ? (m.modelIds.length ? [m.modelIds[0]] : [NONE_GROUP]) : by === "category" ? (m.categories.length ? m.categories : [NONE_GROUP]) : [m.colorId];
    for (const k of keys) add(k, m);
  }
  return [...map.entries()]
    .map(([key, items]) => ({ key, label: labelOf(by, key), items }))
    .sort((a, b) => (a.key === NONE_GROUP ? 1 : b.key === NONE_GROUP ? -1 : a.label.localeCompare(b.label, "tr")));
}

/** Grup karti: ad, mockup sayisi, ilk 4 mockup'in kucuk gorseli. */
function GroupCard({ g, onOpen, countLabel }: { g: MockupGroup; onOpen: () => void; countLabel: string }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-2 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/60 hover:bg-muted/40" data-testid="mockup-group">
        <div className="grid grid-cols-2 gap-1">
          {g.items.slice(0, 4).map((m) => (
            <div key={m.id} className="aspect-square overflow-hidden rounded-md bg-muted">
              <Thumb m={m} />
            </div>
          ))}
          {Array.from({ length: Math.max(0, 4 - g.items.length) }, (_, i) => (
            <div key={`e${i}`} className="aspect-square rounded-md bg-muted/50" />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate font-medium">{g.label}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">{countLabel}</span>
        </div>
      </button>
    </li>
  );
}

function MockupCard({ m, selected, onSelect, onEdit, onDelete, modelLabel }: { m: LibraryMockupDTO; selected: boolean; onSelect: (on: boolean) => void; onEdit: () => void; onDelete: () => void; modelLabel: (id: string) => string }) {
  const t = useT();
  const roles = m.printAreas.map((a) => t(`mbox.role.${a.role}`)).join(" + ");
  const n = m.linkedProfiles.length;
  return (
    <li className="space-y-1.5 rounded-lg border p-2" data-testid="mockup-card" data-color={m.colorName}>
      <Checkbox checked={selected} onCheckedChange={(v) => onSelect(v === true)} aria-label={t("mlib.client.selectAria", { name: m.fileName })} />
      <button type="button" className="relative block w-full" onClick={onEdit} aria-label={t("mlib.client.editMockupAria", { color: m.colorName })}>
        <Thumb m={m} />
        {m.printAreas.map((a) => (
          <span key={a.id} className="pointer-events-none absolute border border-primary bg-primary/10" style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%` }} />
        ))}
      </button>
      <div className="flex items-center justify-between gap-1">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium" title={m.fileName}>
          <ShadeDot shade={m.shade} />
          <span className="truncate">{m.colorName}</span>
        </span>
        <StatusBadge status={m.status} driveMissing={m.driveMissing} />
      </div>
      <Badges m={m} modelLabel={modelLabel} />
      <p className={cn("text-[11px]", m.printAreas.length === 0 ? "text-destructive" : "text-muted-foreground")}>{m.printAreas.length === 0 ? t("mlib.client.noBox") : roles}</p>
      {n === 0 ? (
        <p className="text-[11px] text-muted-foreground" data-testid="linked-count">
          {t("mlib.client.noLinks")}
        </p>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger render={<button type="button" className="text-left text-[11px] text-primary underline-offset-2 hover:underline" data-testid="linked-count" />}>
            {t("mlib.client.linkedCount", { count: n })}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-48" data-testid="linked-profiles">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("mlib.client.linkedLabel")}</DropdownMenuLabel>
              {m.linkedProfiles.map((p) => (
                <DropdownMenuItem key={p.id} render={<Link href={`/profiles/${p.id}#bos-mockup`} />}>
                  {p.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <div className="flex items-center gap-1">
        <Button type="button" size="icon-xs" variant="outline" aria-label={t("mlib.client.edit")} disabled={m.status !== "uploaded"} onClick={onEdit}>
          <Pencil />
        </Button>
        <Button type="button" size="icon-xs" variant="outline" className="ml-auto text-destructive" aria-label={t("mlib.client.delete")} onClick={onDelete} data-testid="delete-mockup">
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

/**
 * "Blank Mockups" sayfası: global kütüphane. Renk listesi, yükleme satırı (Renk · Tişört türü · Cinsiyet · Tasarım yeri · Görünüm · Açıklama),
 * mockup ızgarası + süzgeçler, düzenleme (baskı kutuları dahil) ve Drive'dan ekleme. Dosyalar tarayıcıdan doğrudan Drive'a yüklenir.
 */
export function LibraryClient({ initial, options, driveConnected, initialColor = "", scopeModelIds = null }: { initial: LibraryState; options: MockupFormOptions; driveConnected: boolean; initialColor?: string; /** Tur/marka kapsami: modeli kapsamda olan (ya da modelsiz) mockup'lar gosterilir; null = tumu */ scopeModelIds?: string[] | null }) {
  const t = useT();
  const [state, setState] = useState<LibraryState>(initial);
  const scopeSet = scopeModelIds ? new Set(scopeModelIds) : null;
  const scopedMockups = scopeSet ? state.mockups.filter((m) => m.modelIds.length === 0 || m.modelIds.some((id) => scopeSet.has(id))) : state.mockups;
  // ?color=<id>: o renk hem yukleme formunda hem suzgecte secili gelir (katalogdaki 'Mockup yukle' baglantisi)
  const startColor = initial.colors.some((c) => c.id === initialColor) ? initialColor : "";
  const [fields, setFields] = useState<MockupFieldsValue>({ ...EMPTY_FIELDS, colorId: startColor });
  const [filters, setFilters] = useState<LibraryFilters>({ ...EMPTY_FILTERS, color: startColor });
  const [moreFilters, setMoreFilters] = useState(false);
  // Kartli gorunum: once gruplar (model / kategori / renk), karta tiklayinca o grubun mockup'lari
  const [groupBy, setGroupByState] = useState<GroupBy>("model");
  // Tercih ilk cizimden sonra okunur (sunucu ile ayni ilk cizim; hidrasyon uyusmazligi olmaz)
  useEffect(() => {
    const h = setTimeout(() => {
      try {
        const v = window.localStorage.getItem("mlib-group-by");
        if (v === "category" || v === "color") setGroupByState(v);
      } catch {
        // depolama yoksa varsayilan
      }
    }, 0);
    return () => clearTimeout(h);
  }, []);
  const setGroupBy = (v: GroupBy) => {
    setGroupByState(v);
    setOpenGroup(null);
    try {
      window.localStorage.setItem("mlib-group-by", v);
    } catch {
      // tarayici depolamasi yoksa yalnizca bu oturumda
    }
  };
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const showMore = moreFilters || !!(filters.gender || filters.placement || filters.category || filters.theme || filters.view);
  const modelLabel = (id: string) => options.models?.find((md) => md.id === id)?.label ?? id;
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const input = useRef<HTMLInputElement>(null);
  const retryFiles = useRef(new Map<string, { file: File; id: string }>());

  const { colors } = state;
  const mockups = scopedMockups;
  const effectiveColor = colors.some((c) => c.id === fields.colorId) ? fields.colorId : (colors[0]?.id ?? "");
  const visible = filterMockups(mockups, filters);
  const editingMockup = mockups.find((m) => m.id === editing) ?? null;
  const pendingUploads = uploads.filter((u) => u.phase !== "error").length;

  function patchUpload(key: string, p: Partial<Upload>) {
    setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x)));
  }

  async function uploadOne(file: File, f: MockupFieldsValue, key: string): Promise<string | null> {
    const fail = (msg: string) => {
      patchUpload(key, { phase: "error", error: msg, canRetry: false });
      return msg;
    };
    const problem = checkFile(file, "image");
    if (problem) return fail(problem);
    let meta: { width: number; height: number };
    try {
      meta = await readImageSize(file);
    } catch (err) {
      return fail(err instanceof Error ? err.message : t("mlib.client.fileUnreadable"));
    }
    const mime = guessMime(file);
    const prep = await prepareLibraryUploadAction({
      origin: window.location.origin,
      name: file.name,
      mimeType: mime,
      size: file.size,
      width: meta.width > 0 ? meta.width : undefined,
      height: meta.height > 0 ? meta.height : undefined,
      colorId: f.colorId,
      garmentType: f.garmentType,
      modelIds: f.modelIds,
      ageGroup: f.ageGroup,
      angle: f.angle,
      categories: f.categories,
      themes: f.themes,
      genders: f.genders,
      placements: f.placements,
      views: f.views,
      viewNote: f.viewNote.trim(),
    });
    if (!prep.ok) return fail(prep.error);
    return finishUpload(prep.data.id, prep.data.uploadUrl, file, mime, key);
  }

  async function finishUpload(id: string, uploadUrl: string, file: File, mime: string, key: string): Promise<string | null> {
    retryFiles.current.set(key, { file, id });
    patchUpload(key, { phase: "uploading", pct: 0, error: undefined, canRetry: false });
    try {
      const { id: driveFileId } = await putFile(uploadUrl, file, mime, (loaded, total) => patchUpload(key, { pct: Math.round((loaded / total) * 100) }));
      patchUpload(key, { phase: "verifying", pct: 100 });
      const res = await completeLibraryUploadAction({ id, driveFileId });
      if (!res.ok) {
        patchUpload(key, { phase: "error", error: res.error, canRetry: true });
        return res.error;
      }
      setState(res.data);
      retryFiles.current.delete(key);
      setUploads((u) => u.filter((x) => x.key !== key));
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("mlib.client.uploadFailed");
      await failLibraryUploadAction(id).catch(() => undefined);
      patchUpload(key, { phase: "error", error: msg, canRetry: true });
      return msg;
    }
  }

  async function retry(key: string) {
    const r = retryFiles.current.get(key);
    if (!r) return;
    patchUpload(key, { phase: "preparing", error: undefined });
    const res = await retryLibraryUploadAction(r.id);
    if (!res.ok) {
      patchUpload(key, { phase: "error", error: res.error });
      return;
    }
    await finishUpload(r.id, res.data.uploadUrl, r.file, guessMime(r.file), key);
  }

  async function uploadMany(files: File[]) {
    if (files.length === 0) return;
    setBusy(true);
    let failed = 0;
    // Sirayla: dosya adi cakisma ekleri ve sira numaralari karismasin.
    for (const file of files) {
      const key = `u${++seq}`;
      setUploads((u) => [...u, { key, name: file.name, pct: 0, phase: "preparing" }]);
      const err = await uploadOne(file, { ...fields, colorId: effectiveColor }, key);
      if (err) {
        failed++;
        toast.error(err);
      }
    }
    setBusy(false);
    if (failed === 0) toast.success(files.length > 1 ? t("mlib.client.uploadedMany", { count: files.length }) : t("mlib.client.uploadedOne"));
  }

  async function afterDeleted() {
    setSelected(new Set());
    const res = await refreshLibraryAction();
    if (res.ok) setState(res.data);
  }

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const colorFilterOptions = colors.map((c) => ({ value: c.id, label: c.name }));
  const valueLabel = useValueLabel();
  const used = (pick: (m: LibraryMockupDTO) => string[]) => [...new Set(mockups.flatMap(pick))].map((v) => ({ value: v, label: valueLabel(v) }));

  const mockupsTab = (
    <div className="space-y-5">
      {!driveConnected && (
        <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {t("mlib.client.driveNotConnected")}
        </p>
      )}


      <div className="space-y-3 rounded-lg border bg-muted/30 p-3" data-testid="upload-row">
        <MockupFields idPrefix="up" value={{ ...fields, colorId: effectiveColor }} onChange={setFields} colors={colors} options={options} disabled={busy} />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            hidden
            data-testid="mockup-input"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void uploadMany(files);
            }}
          />
          <Button type="button" size="sm" disabled={busy || !driveConnected || !effectiveColor} onClick={() => input.current?.click()}>
            <Upload /> {t("mlib.client.upload")}
          </Button>
          <DriveImportLibrary colors={colors} options={options} defaults={{ ...fields, colorId: effectiveColor }} disabled={busy || !driveConnected} onState={setState} />
        </div>
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-1.5 rounded-lg border p-3" data-testid="upload-list" aria-live="polite">
          {uploads.map((u) => (
            <li key={u.key} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="max-w-60 truncate font-medium">{u.name}</span>
              {u.phase === "error" ? (
                <>
                  <span className="text-destructive">{u.error}</span>
                  {u.canRetry && (
                    <Button type="button" size="xs" variant="outline" onClick={() => void retry(u.key)}>
                      <RefreshCw /> {t("mlib.client.retry")}
                    </Button>
                  )}
                  <Button type="button" size="xs" variant="ghost" onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>
                    {t("mlib.client.dismiss")}
                  </Button>
                </>
              ) : (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span className="text-muted-foreground">
                    {u.phase === "preparing" ? t("mlib.client.phasePreparing") : u.phase === "uploading" ? t("mlib.client.phaseUploading") : t("mlib.client.phaseVerifying")}
                    {u.phase === "uploading" ? ` %${u.pct}` : ""}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {pendingUploads > 0 && <p className="text-xs text-muted-foreground">{t("mlib.client.dontClose")}</p>}

      <div className="flex flex-wrap items-end gap-3" data-testid="filters">
        <div className="space-y-1.5">
          <Label htmlFor="f-color">{t("mlib.client.filterColor")}</Label>
          <SingleSelect id="f-color" className="w-44" value={filters.color} onChange={(v) => setFilters((f) => ({ ...f, color: v }))} options={colorFilterOptions} clearLabel={t("mlib.client.all")} placeholder={t("mlib.client.all")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-model">{t("mlib.client.filterModel")}</Label>
          <SingleSelect id="f-model" className="w-44" value={filters.model} onChange={(v) => setFilters((f) => ({ ...f, model: v }))} options={(options.models ?? []).filter((md) => scopedMockups.some((m) => m.modelIds.includes(md.id))).map((md) => ({ value: md.id, label: md.label }))} clearLabel={t("mlib.client.all")} placeholder={t("mlib.client.all")} />
        </div>
        {/* Az kullanilan filtreler katlanir (secili olan varsa acik gelir) */}
        {showMore ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="f-gender">{t("mlib.client.filterGender")}</Label>
              <SingleSelect id="f-gender" className="w-44" value={filters.gender} onChange={(v) => setFilters((f) => ({ ...f, gender: v }))} options={used((m) => m.genders)} clearLabel={t("mlib.client.all")} placeholder={t("mlib.client.all")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-placement">{t("mlib.client.filterPlacement")}</Label>
              <SingleSelect id="f-placement" className="w-44" value={filters.placement} onChange={(v) => setFilters((f) => ({ ...f, placement: v }))} options={used((m) => m.placements)} clearLabel={t("mlib.client.all")} placeholder={t("mlib.client.all")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-category">{t("ctlg.mock.category")}</Label>
              <SingleSelect id="f-category" className="w-44" value={filters.category} onChange={(v) => setFilters((f) => ({ ...f, category: v }))} options={used((m) => m.categories)} clearLabel={t("mlib.client.all")} placeholder={t("mlib.client.all")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-theme">{t("ctlg.mock.theme")}</Label>
              <SingleSelect id="f-theme" className="w-44" value={filters.theme} onChange={(v) => setFilters((f) => ({ ...f, theme: v }))} options={used((m) => m.themes)} clearLabel={t("mlib.client.all")} placeholder={t("mlib.client.all")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-view">{t("mlib.client.filterView")}</Label>
              <SingleSelect id="f-view" className="w-44" value={filters.view} onChange={(v) => setFilters((f) => ({ ...f, view: v }))} options={used((m) => m.views)} clearLabel={t("mlib.client.all")} placeholder={t("mlib.client.all")} />
            </div>
          </>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={() => setMoreFilters(true)}>
            {t("mlib.client.moreFilters")}
          </Button>
        )}
        {JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS) && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setFilters(EMPTY_FILTERS)}>
            {t("mlib.client.clearFilters")}
          </Button>
        )}
        <span className="ml-auto text-xs text-muted-foreground" data-testid="count">
          {t("mlib.client.countOf", { shown: visible.length, total: mockups.length })}
        </span>
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-2 text-sm">
          <span className="tabular-nums">{t("mlib.client.selectedN", { count: selected.size })}</span>
          <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteTarget({ kind: "blankMockup", ids: [...selected], title: t("mlib.client.deleteSelectedTitle", { count: selected.size }) })}>
            <Trash2 /> {t("mlib.client.deleteSelected")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            {t("mlib.client.clearSelection")}
          </Button>
        </div>
      )}

      {mockups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("mlib.client.emptyLibrary")}</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("mlib.client.noMatch")}</p>
      ) : (
        (() => {
          const labelOf = (by: GroupBy, key: string) =>
            key === NONE_GROUP ? t(`mlib.groups.none.${by}`) : by === "model" ? modelLabel(key) : by === "color" ? (colors.find((c) => c.id === key)?.name ?? key) : key;
          const groups = groupMockups(visible, groupBy, labelOf);
          const current = openGroup ? groups.find((g) => g.key === openGroup) : null;
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {current ? (
                  <>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setOpenGroup(null)} data-testid="mockup-group-back">
                      <ArrowLeft /> {t(`mlib.groups.all.${groupBy}`)}
                    </Button>
                    <span className="font-medium">{current.label}</span>
                    <span className="text-xs text-muted-foreground">{t("mlib.groups.count", { count: current.items.length })}</span>
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">{t("mlib.groups.hint")}</span>
                )}
                <div className="ml-auto inline-flex rounded-lg border p-0.5" role="group" aria-label={t("mlib.groups.by")}>
                  {GROUP_BYS.map((b) => (
                    <button key={b} type="button" aria-pressed={groupBy === b} onClick={() => setGroupBy(b)} className={cn("rounded-md px-2.5 py-1 text-xs font-medium", groupBy === b ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
                      {t(`mlib.groups.byOpt.${b}`)}
                    </button>
                  ))}
                </div>
              </div>
              {current ? (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6" data-testid="mockup-grid">
                  {current.items.map((m) => (
                    <MockupCard key={m.id} m={m} modelLabel={modelLabel} selected={selected.has(m.id)} onSelect={(on) => toggle(m.id, on)} onEdit={() => setEditing(m.id)} onDelete={() => setDeleteTarget({ kind: "blankMockup", ids: [m.id], title: t("mlib.client.deleteOneTitle", { name: m.fileName }) })} />
                  ))}
                </ul>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" data-testid="mockup-groups">
                  {groups.map((g) => (
                    <GroupCard key={g.key} g={g} onOpen={() => setOpenGroup(g.key)} countLabel={t("mlib.groups.count", { count: g.items.length })} />
                  ))}
                </ul>
              )}
            </div>
          );
        })()
      )}
    </div>
  );


  return (
    <div className="space-y-5">
      {colors.length === 0 && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-sm text-amber-700 dark:text-amber-400" data-testid="no-colors-warning">
          {t("mlib.client.noColorsWarn")}{" "}
          <Link href="/renkler" className="font-medium underline">
            {t("ctlg.colorsCard.title")} →
          </Link>
        </p>
      )}
      {mockupsTab}
      {editingMockup && (
        <MockupEditDialog
          key={editingMockup.id}
          mockup={editingMockup}
          others={mockups.filter((m) => m.id !== editingMockup.id)}
          colors={colors}
          options={options}
         
          onApplied={setState}
          onClose={() => setEditing(null)}
          onSaved={(s) => {
            setState(s);
            setEditing(null);
          }}
        />
      )}
      <DeleteDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} onDeleted={() => void afterDeleted()} />
    </div>
  );
}
