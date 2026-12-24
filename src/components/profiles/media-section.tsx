"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Film, ImagePlus, Loader2, RefreshCw, Ruler, Trash2 } from "lucide-react";
import {
  completeMediaUploadAction,
  failMediaUploadAction,
  moveMediaAction,
  prepareMediaUploadAction,
  retryMediaUploadAction,
  setFixedPhotosPositionAction,
  type MediaResult,
} from "@/app/(dashboard)/profiles/media-actions";
import { DeleteDialog, type DeleteTarget } from "@/components/trash/delete-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";
import { checkFile, checkVideoDuration, convertWebpToJpeg, formatBytes, guessMime, mediaThumbUrl, readImageSize, readVideoMeta, PREVIEW_PX } from "@/lib/profile-media/client";
import {
  FIXED_PHOTO_POSITIONS,
  MAX_FIXED_PHOTOS,
  MAX_LISTING_IMAGES,
  VIDEO_MAX_SEC,
  VIDEO_MIN_SEC,
  isVideoDurationOk,
  type FixedPhotosPosition,
  type MediaKind,
  type ProfileMediaState,
} from "@/lib/profile-media/types";
import { putFile } from "@/lib/uploads/browser";
import { Section, SimpleSelect } from "./form-parts";
import { DriveImportMedia } from "./drive-import";
import { ProfileModelMediaList, type ProfileModelMedia } from "@/components/catalog/profile-models-sync";
import { ProfileChartBuilder, type ProfileChartModel } from "./profile-chart";

type Upload = { key: string; name: string; pct: number; phase: "Preparing" | "Uploading" | "Verifying" | "error"; error?: string; canRetry?: boolean };

/** Dahili asama degeri (Turkce sabit) -> gorunen metin anahtari. */
const PHASE_KEYS = { "Preparing": "pmedia.phasePreparing", "Uploading": "pmedia.phaseUploading", "Verifying": "pmedia.phaseVerifying" } as const;

let seq = 0;

function StatusBadge({ status, driveMissing, t }: { status: string; driveMissing?: boolean; t: TFunction }) {
  if (status === "uploaded") return null;
  return (
    <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
      {driveMissing ? t("pmedia.driveMissing") : status === "pending" ? t("pmedia.statusPending") : t("pmedia.statusFailed")}
    </span>
  );
}

/**
 * Profil "Images" bolumu: sabit fotograflar, tek video .
 * Dosyalar tarayicidan dogrudan Google Drive'a yuklenir (sunucudan gecmez); degisiklikler aninda kaydedilir
 * (formun Kaydet dugmesinden bagimsiz).
 */
export function MediaSection({
  profileId,
  state,
  onChange,
  driveConnected,
  modelMedia = [],
  chartModels = [],
  storeName = "",
}: {
  modelMedia?: ProfileModelMedia[];
  /** Chart olusturucu icin profilin modelleri (bossa dugme gizlenir) */
  chartModels?: ProfileChartModel[];
  storeName?: string;
  profileId: string | null;
  state: ProfileMediaState;
  onChange: (state: ProfileMediaState) => void;
  driveConnected: boolean;
}) {
  const t = useT();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [busy, setBusy] = useBusyState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [selPhotos, setSelPhotos] = useState<ReadonlySet<string>>(new Set());
  const [chartOpen, setChartOpen] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const retryFiles = useRef(new Map<string, { file: File; kind: MediaKind; id: string }>());

  function apply(res: MediaResult): boolean {
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    onChange(res.data);
    return true;
  }

  function patchUpload(key: string, p: Partial<Upload>) {
    setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x)));
  }

  /** Tek dosya: dogrula -> oturum ac -> Drive'a PUT -> sunucuda dogrula. Hata mesaji dondurur (basariysa null). */
  async function uploadOne(kind: MediaKind, file: File, key: string): Promise<string | null> {
    if (!profileId) return t("pmedia.prepFirst");
    const fail = (msg: string) => {
      patchUpload(key, { phase: "error", error: msg, canRetry: false });
      return msg;
    };
    const problem = checkFile(file, kind === "video" ? "video" : "image");
    if (problem) return fail(problem);
    // Sabit fotograflar: Etsy/Drive'a yalnizca jpg/png gitsin diye WebP tarayicida JPEG'e cevrilir.
    if (kind === "photo" && guessMime(file) === "image/webp") {
      try {
        file = await convertWebpToJpeg(file);
      } catch (err) {
        return fail(err instanceof Error ? err.message : t("pmedia.webpFailed"));
      }
    }
    let meta: { width: number; height: number; durationSec?: number };
    try {
      if (kind === "video") {
        meta = await readVideoMeta(file);
        const d = checkVideoDuration(meta.durationSec!);
        if (d) return fail(d);
      } else {
        meta = await readImageSize(file);
      }
    } catch (err) {
      return fail(err instanceof Error ? err.message : t("pmedia.readFailed"));
    }
    const mime = guessMime(file);
    const prep = await prepareMediaUploadAction({
      profileId,
      origin: window.location.origin,
      kind,
      name: file.name,
      mimeType: mime,
      size: file.size,
      width: meta.width > 0 ? meta.width : undefined,
      height: meta.height > 0 ? meta.height : undefined,
      durationSec: meta.durationSec,
    });
    if (!prep.ok) return fail(prep.error);
    return finishUpload(kind, prep.data.id, prep.data.uploadUrl, file, mime, key);
  }

  async function finishUpload(kind: MediaKind, id: string, uploadUrl: string, file: File, mime: string, key: string): Promise<string | null> {
    retryFiles.current.set(key, { file, kind, id });
    patchUpload(key, { phase: "Uploading", pct: 0, error: undefined, canRetry: false });
    try {
      const { id: driveFileId } = await putFile(uploadUrl, file, mime, (loaded, total) => patchUpload(key, { pct: Math.round((loaded / total) * 100) }));
      patchUpload(key, { phase: "Verifying", pct: 100 });
      const res = await completeMediaUploadAction({ kind, id, driveFileId });
      if (!res.ok) {
        patchUpload(key, { phase: "error", error: res.error, canRetry: true });
        return res.error;
      }
      onChange(res.data);
      retryFiles.current.delete(key);
      setUploads((u) => u.filter((x) => x.key !== key));
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("pmedia.uploadFailed");
      await failMediaUploadAction(kind, id).catch(() => undefined);
      patchUpload(key, { phase: "error", error: msg, canRetry: true });
      return msg;
    }
  }

  async function retry(key: string) {
    const r = retryFiles.current.get(key);
    if (!r) return;
    patchUpload(key, { phase: "Preparing", error: undefined });
    const res = await retryMediaUploadAction(r.kind, r.id);
    if (!res.ok) {
      patchUpload(key, { phase: "error", error: res.error });
      return;
    }
    await finishUpload(r.kind, r.id, res.data.uploadUrl, r.file, guessMime(r.file), key);
  }

  async function uploadMany(kind: MediaKind, files: File[]) {
    if (files.length === 0) return;
    setBusy(true);
    let failed = 0;
    // Sirayla: dosya adi numaralari ve sira numaralari cakismasin.
    for (const file of files) {
      const key = `u${++seq}`;
      setUploads((u) => [...u, { key, name: file.name, pct: 0, phase: "Preparing" }]);
      const err = await uploadOne(kind, file, key);
      if (err) {
        failed++;
        toast.error(err);
        // Hata satiri ekranda kalir; dosya yeniden denenebilir.
      }
    }
    setBusy(false);
    if (failed === 0) toast.success(files.length > 1 ? t("pmedia.uploadedMany", { count: files.length }) : t("pmedia.uploadedOne"));
  }

  /** Chart PNG'si: sabit fotograf olarak ayni yukleme akisiyla eklenir. */
  async function uploadChart(blob: Blob, title: string): Promise<boolean> {
    const file = new File([blob], `${title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "chart"}.png`, { type: "image/png" });
    const key = `u${++seq}`;
    setUploads((u) => [...u, { key, name: file.name, pct: 0, phase: "Preparing" }]);
    setBusy(true);
    const err = await uploadOne("photo", file, key);
    setBusy(false);
    if (err) toast.error(err);
    return err === null;
  }

  function remove(kind: MediaKind, id: string, label: string) {
    setDeleteTarget({ kind: "profileMedia", ids: [id], title: t("pmedia.confirmDelete", { name: label }) });
  }

  function toggle(set: ReadonlySet<string>, setter: (s: ReadonlySet<string>) => void, id: string, on: boolean) {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    setter(next);
  }

  /** Silinenler'e tasinan kayitlari yerel durumdan cikarir. */
  function afterDeleted(ids: string[]) {
    const gone = new Set(ids);
    onChange({
      ...state,
      photos: state.photos.filter((p) => !gone.has(p.id)),
      video: state.video && gone.has(state.video.id) ? null : state.video,
    });
    setSelPhotos(new Set());
  }

  async function move(kind: "photo", id: string, dir: "up" | "down") {
    setBusy(true);
    apply(await moveMediaAction(kind, id, dir));
    setBusy(false);
  }

  async function setPosition(position: FixedPhotosPosition) {
    if (!profileId) return;
    setBusy(true);
    apply(await setFixedPhotosPositionAction(profileId, position));
    setBusy(false);
  }

  // --- Gorunum
  if (!profileId) {
    return (
      <Section id="gorseller" title={t("pmedia.sectionTitle")} description={t("pmedia.sectionShort")}>
        <p className="text-sm text-muted-foreground" data-testid="media-needs-save">
          {t("pmedia.needsSave")}
        </p>
      </Section>
    );
  }

  const uploadedPhotos = state.photos.filter((p) => p.status === "uploaded").length;
  const pendingUploads = uploads.filter((u) => u.phase !== "error").length;

  return (
    <Section
      id="gorseller"
      title={t("pmedia.sectionTitle")}
      description={t("pmedia.description", { max: MAX_LISTING_IMAGES })}
    >
      {!driveConnected && (
        <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {t("pmedia.driveOff")}
        </p>
      )}

      {chartOpen && (
        <ProfileChartBuilder profileId={profileId} models={chartModels} storeName={storeName} canAdd={driveConnected} onClose={() => setChartOpen(false)} onUpload={(blob, title) => uploadChart(blob, title)} />
      )}
      {/* Sabit fotograflar */}
      <div className="space-y-3" data-testid="fixed-photos">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">{t("pmedia.photosTitle")}</h3>
            <p className="text-xs text-muted-foreground">
              {t("pmedia.photosHint", { count: uploadedPhotos, max: MAX_FIXED_PHOTOS })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="fixed-pos" className="text-xs">
              {t("pmedia.position")}
            </Label>
            <SimpleSelect
              id="fixed-pos"
              className="w-48"
              value={state.fixedPhotosPosition}
              onChange={(v) => void setPosition(v as FixedPhotosPosition)}
              items={FIXED_PHOTO_POSITIONS.map((p) => ({ value: p, label: t(`etsyOpts.photoPos.${p}`) }))}
            />
            <input
              ref={photoInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              hidden
              data-testid="photo-input"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void uploadMany("photo", files);
              }}
            />
            <Button type="button" size="sm" variant="outline" disabled={busy || !driveConnected || state.photos.length >= MAX_FIXED_PHOTOS} onClick={() => photoInput.current?.click()}>
              <ImagePlus /> {t("pmedia.addPhoto")}
            </Button>
            <DriveImportMedia profileId={profileId} folderId={state.profileFolderId} disabled={busy || !driveConnected} onChange={onChange} />
            {chartModels.length > 0 && (
              <Button type="button" size="sm" variant="outline" disabled={busy || !driveConnected || state.photos.length >= MAX_FIXED_PHOTOS} onClick={() => setChartOpen(true)} data-testid="profile-chart-open">
                <Ruler /> {t("ctlg.chart.open")}
              </Button>
            )}
          </div>
        </div>
        {selPhotos.size > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <span className="tabular-nums">{t("pmedia.selected", { count: selPhotos.size })}</span>
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteTarget({ kind: "profileMedia", ids: [...selPhotos], title: t("pmedia.confirmDeleteMany", { count: selPhotos.size }) })}>
              <Trash2 /> {t("pmedia.deleteSelected")}
            </Button>
          </div>
        )}
        {state.photos.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("pmedia.noPhotos")}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {state.photos.map((p, i) => (
              <li key={p.id} className="space-y-1.5 rounded-lg border p-2" data-testid="fixed-photo">
                <Checkbox checked={selPhotos.has(p.id)} onCheckedChange={(v) => toggle(selPhotos, setSelPhotos, p.id, v === true)} aria-label={t("pmedia.selectAria", { name: p.fileName })} />
                <Thumb media={p} />
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs" title={p.fileName}>
                    {i + 1}. {p.fileName}
                  </span>
                  <StatusBadge status={p.status} driveMissing={p.driveMissing} t={t} />
                </div>
                <div className="flex items-center gap-1">
                  <Button type="button" size="icon-xs" variant="outline" aria-label={t("pmedia.moveUp")} disabled={busy || i === 0} onClick={() => void move("photo", p.id, "up")}>
                    <ArrowUp />
                  </Button>
                  <Button type="button" size="icon-xs" variant="outline" aria-label={t("pmedia.moveDown")} disabled={busy || i === state.photos.length - 1} onClick={() => void move("photo", p.id, "down")}>
                    <ArrowDown />
                  </Button>
                  <Button type="button" size="icon-xs" variant="outline" className="ml-auto text-destructive" aria-label={t("pmedia.delete")} disabled={busy} onClick={() => remove("photo", p.id, p.fileName)}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {profileId && modelMedia.length > 0 && <ProfileModelMediaList profileId={profileId} media={modelMedia} />}

      {/* Video */}
      <div className="space-y-3 border-t pt-5" data-testid="fixed-video">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">{t("pmedia.video")}</h3>
            <p className="text-xs text-muted-foreground">
              {t("pmedia.videoHint", { min: VIDEO_MIN_SEC, max: VIDEO_MAX_SEC })}
            </p>
          </div>
          <input
            ref={videoInput}
            type="file"
            accept="video/mp4,video/quicktime,.mp4,.mov"
            hidden
            data-testid="video-input"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void uploadMany("video", files.slice(0, 1));
            }}
          />
          {!state.video && (
            <Button type="button" size="sm" variant="outline" disabled={busy || !driveConnected} onClick={() => videoInput.current?.click()}>
              <Film /> {t("pmedia.addVideo")}
            </Button>
          )}
        </div>
        {state.video ? (
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-md bg-muted">
              <Film className="size-6 text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium" title={state.video.fileName}>
                {state.video.fileName}
              </p>
              <p className="text-xs text-muted-foreground">
                {state.video.durationSec != null ? t("pmedia.seconds", { value: Math.round(state.video.durationSec * 10) / 10 }) : t("pmedia.durationUnknown")} · {formatBytes(state.video.sizeBytes)}
                {state.video.width && state.video.height ? ` · ${state.video.width}×${state.video.height}` : ""}
              </p>
              {state.video.durationSec != null && !isVideoDurationOk(state.video.durationSec) && (
                <p className="text-xs text-destructive">{t("pmedia.durationBad", { min: VIDEO_MIN_SEC, max: VIDEO_MAX_SEC })}</p>
              )}
            </div>
            <StatusBadge status={state.video.status} driveMissing={state.video.driveMissing} t={t} />
            <Button type="button" size="icon-sm" variant="outline" className="text-destructive" aria-label={t("pmedia.deleteVideo")} disabled={busy} onClick={() => remove("video", state.video!.id, state.video!.fileName)}>
              <Trash2 />
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("pmedia.noVideo")}</p>
        )}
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
                      <RefreshCw /> {t("pmedia.retry")}
                    </Button>
                  )}
                  <Button type="button" size="xs" variant="ghost" onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>
                    {t("pmedia.close")}
                  </Button>
                </>
              ) : (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span className="text-muted-foreground">
                    {t(PHASE_KEYS[u.phase])}
                    {u.phase === "Uploading" ? ` %${u.pct}` : ""}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {pendingUploads > 0 && <p className="text-xs text-muted-foreground">{t("pmedia.keepOpen")}</p>}

      <DeleteDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => afterDeleted(deleteTarget?.ids ?? [])}
      />
    </Section>
  );
}

function Thumb({ media }: { media: { id: string; status: string; fileName: string } }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="flex aspect-square items-center justify-center overflow-hidden rounded-md bg-muted">
      {media.status === "uploaded" && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaThumbUrl(media.id, PREVIEW_PX)} alt={media.fileName} loading="lazy" className="size-full object-contain" onError={() => setBroken(true)} />
      ) : (
        <ImagePlus className="size-6 text-muted-foreground" />
      )}
    </div>
  );
}
