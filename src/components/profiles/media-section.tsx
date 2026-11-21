"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, CopyCheck, Film, ImagePlus, Loader2, Pencil, RefreshCw, Trash2, Upload } from "lucide-react";
import {
  completeMediaUploadAction,
  failMediaUploadAction,
  applyBoxesToMockupsAction,
  moveMediaAction,
  prepareMediaUploadAction,
  retryMediaUploadAction,
  setFixedPhotosPositionAction,
  updateMockupAction,
  type MediaResult,
} from "@/app/(dashboard)/profiles/media-actions";
import { DeleteDialog, type DeleteTarget } from "@/components/trash/delete-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PRINT_ROLE_LABELS, type PrintArea } from "@/lib/mockups/geometry";
import { checkFile, checkVideoDuration, convertWebpToJpeg, formatBytes, guessMime, mediaThumbUrl, readImageSize, readVideoMeta } from "@/lib/profile-media/client";
import {
  FIXED_PHOTO_POSITION_LABELS,
  FIXED_PHOTO_POSITIONS,
  MAX_FIXED_PHOTOS,
  MAX_LISTING_IMAGES,
  VIDEO_MAX_SEC,
  VIDEO_MIN_SEC,
  isVideoDurationOk,
  type BlankMockupDTO,
  type FixedPhotosPosition,
  type MediaKind,
  type ProfileMediaState,
} from "@/lib/profile-media/types";
import type { ColorOption } from "@/lib/profiles/types";
import { putFile } from "@/lib/uploads/browser";
import { cn } from "@/lib/utils";
import { Section, SimpleSelect } from "./form-parts";
import { SyncButton } from "@/components/sync/sync-button";
import { DriveImportMedia, DriveImportMockups } from "./drive-import";
import { MockupBoxEditor } from "./mockup-box-editor";
import { defaultMockupOptionLists, optionsWith, suggestPlacements, type MockupOptionLists } from "@/lib/profile-media/options";
import { MultiSelect } from "./multi-select";

type Upload = { key: string; name: string; pct: number; phase: "hazırlanıyor" | "yükleniyor" | "doğrulanıyor" | "hata"; error?: string; canRetry?: boolean };
type Extra = { colorValue?: string; genders?: string[]; placements?: string[]; views?: string[]; viewNote?: string };

/** Mockup ozeti: cinsiyet / tasarim yeri / gorunum / aciklama kucuk rozetler olarak. */
function MockupBadges({ m }: { m: Pick<BlankMockupDTO, "genders" | "placements" | "views" | "viewNote"> }) {
  const items = [...m.genders, ...m.placements, ...m.views, ...(m.viewNote ? [m.viewNote] : [])];
  if (items.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((t, i) => (
        <span key={`${t}-${i}`} className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
          {t}
        </span>
      ))}
    </span>
  );
}

let seq = 0;

function ShadeDot({ shade }: { shade: ColorOption["shade"] }) {
  return (
    <span
      aria-label={shade === "light" ? "Açık renk" : "Koyu renk"}
      title={shade === "light" ? "Açık renk" : "Koyu renk"}
      className={cn("inline-block size-3 shrink-0 rounded-full border", shade === "light" ? "bg-white" : "bg-neutral-900")}
    />
  );
}

function StatusBadge({ status, driveMissing }: { status: string; driveMissing?: boolean }) {
  if (status === "uploaded") return null;
  return (
    <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
      {driveMissing ? "Drive'da bulunamadı" : status === "pending" ? "Yükleme tamamlanmadı" : "Yükleme başarısız"}
    </span>
  );
}

/**
 * Profil "Görseller" bolumu: sabit fotograflar, tek video ve baski alanli bos mockup'lar.
 * Dosyalar tarayicidan dogrudan Google Drive'a yuklenir (sunucudan gecmez); degisiklikler aninda kaydedilir
 * (formun Kaydet dugmesinden bagimsiz).
 */
export function MediaSection({
  profileId,
  state,
  onChange,
  colors,
  driveConnected,
  mockupOptions = defaultMockupOptionLists(),
}: {
  mockupOptions?: MockupOptionLists;
  profileId: string | null;
  state: ProfileMediaState;
  onChange: (state: ProfileMediaState) => void;
  /** Formdaki (adli) renkler */
  colors: ColorOption[];
  driveConnected: boolean;
}) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [busy, setBusy] = useState(false);
  const [mockColor, setMockColor] = useState("");
  const [mockGenders, setMockGenders] = useState<string[]>([]);
  const [mockPlacements, setMockPlacements] = useState<string[]>([]);
  const [mockViews, setMockViews] = useState<string[]>([]);
  const [mockNote, setMockNote] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [selPhotos, setSelPhotos] = useState<ReadonlySet<string>>(new Set());
  const [selMockups, setSelMockups] = useState<ReadonlySet<string>>(new Set());
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const mockInput = useRef<HTMLInputElement>(null);
  const retryFiles = useRef(new Map<string, { file: File; kind: MediaKind; id: string }>());

  const colorValues = colors.map((c) => c.value);
  const effectiveColor = colorValues.includes(mockColor) ? mockColor : (colorValues[0] ?? "");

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
  async function uploadOne(kind: MediaKind, file: File, extra: Extra, key: string): Promise<string | null> {
    if (!profileId) return "Önce profili kaydedin.";
    const fail = (msg: string) => {
      patchUpload(key, { phase: "hata", error: msg, canRetry: false });
      return msg;
    };
    const problem = checkFile(file, kind === "video" ? "video" : "image");
    if (problem) return fail(problem);
    // Sabit fotograflar: Etsy/Drive'a yalnizca jpg/png gitsin diye WebP tarayicida JPEG'e cevrilir.
    if (kind === "photo" && guessMime(file) === "image/webp") {
      try {
        file = await convertWebpToJpeg(file);
      } catch (err) {
        return fail(err instanceof Error ? err.message : "WebP dosyası JPEG'e dönüştürülemedi.");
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
      return fail(err instanceof Error ? err.message : "Dosya okunamadı.");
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
      colorValue: extra.colorValue,
      genders: extra.genders,
      placements: extra.placements,
      views: extra.views,
      viewNote: extra.viewNote,
    });
    if (!prep.ok) return fail(prep.error);
    return finishUpload(kind, prep.data.id, prep.data.uploadUrl, file, mime, key);
  }

  async function finishUpload(kind: MediaKind, id: string, uploadUrl: string, file: File, mime: string, key: string): Promise<string | null> {
    retryFiles.current.set(key, { file, kind, id });
    patchUpload(key, { phase: "yükleniyor", pct: 0, error: undefined, canRetry: false });
    try {
      const { id: driveFileId } = await putFile(uploadUrl, file, mime, (loaded, total) => patchUpload(key, { pct: Math.round((loaded / total) * 100) }));
      patchUpload(key, { phase: "doğrulanıyor", pct: 100 });
      const res = await completeMediaUploadAction({ kind, id, driveFileId });
      if (!res.ok) {
        patchUpload(key, { phase: "hata", error: res.error, canRetry: true });
        return res.error;
      }
      onChange(res.data);
      retryFiles.current.delete(key);
      setUploads((u) => u.filter((x) => x.key !== key));
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Yükleme başarısız.";
      await failMediaUploadAction(kind, id).catch(() => undefined);
      patchUpload(key, { phase: "hata", error: msg, canRetry: true });
      return msg;
    }
  }

  async function retry(key: string) {
    const r = retryFiles.current.get(key);
    if (!r) return;
    patchUpload(key, { phase: "hazırlanıyor", error: undefined });
    const res = await retryMediaUploadAction(r.kind, r.id);
    if (!res.ok) {
      patchUpload(key, { phase: "hata", error: res.error });
      return;
    }
    await finishUpload(r.kind, r.id, res.data.uploadUrl, r.file, guessMime(r.file), key);
  }

  async function uploadMany(kind: MediaKind, files: File[], extra: Extra = {}) {
    if (files.length === 0) return;
    setBusy(true);
    let failed = 0;
    // Sirayla: dosya adi numaralari ve sira numaralari cakismasin.
    for (const file of files) {
      const key = `u${++seq}`;
      setUploads((u) => [...u, { key, name: file.name, pct: 0, phase: "hazırlanıyor" }]);
      const err = await uploadOne(kind, file, extra, key);
      if (err) {
        failed++;
        toast.error(err);
        // Hata satiri ekranda kalir; dosya yeniden denenebilir.
      }
    }
    setBusy(false);
    if (failed === 0) toast.success(files.length > 1 ? `${files.length} dosya yüklendi.` : "Dosya yüklendi.");
  }

  function remove(kind: MediaKind, id: string, label: string) {
    setDeleteTarget({ kind: kind === "mockup" ? "blankMockup" : "profileMedia", ids: [id], title: `"${label}" silinsin mi?` });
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
      mockups: state.mockups.filter((m) => !gone.has(m.id)),
      video: state.video && gone.has(state.video.id) ? null : state.video,
    });
    setSelPhotos(new Set());
    setSelMockups(new Set());
  }

  async function move(kind: "photo" | "mockup", id: string, dir: "up" | "down") {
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
      <Section id="gorseller" title="Görseller" description="Sabit fotoğraflar, video ve baskı alanlı boş mockup'lar.">
        <p className="text-sm text-muted-foreground" data-testid="media-needs-save">
          Görselleri eklemek için önce profili kaydedin; ardından bu sayfaya dönüp yükleyebilirsiniz.
        </p>
      </Section>
    );
  }

  const uploadedPhotos = state.photos.filter((p) => p.status === "uploaded").length;
  const colorSet = new Set(colorValues);
  const orphanMockups = state.mockups.filter((m) => !colorSet.has(m.colorValue));
  const editingMockup = state.mockups.find((m) => m.id === editing) ?? null;
  const pendingUploads = uploads.filter((u) => u.phase !== "hata").length;

  return (
    <Section
      id="gorseller"
      title="Görseller"
      description={`Her ilana eklenen sabit görseller ve baskı alanı kutularıyla işaretli boş mockup'lar. Dosyalar Google Drive'a yüklenir; değişiklikler anında kaydedilir. Etsy ilan başına en fazla ${MAX_LISTING_IMAGES} görsel ve 1 video kabul eder.`}
    >
      {!driveConnected && (
        <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Google Drive bağlı değil; yükleme yapılamaz. Ayarlar sayfasından Drive&apos;a bağlanın.
        </p>
      )}

      <div className="flex flex-wrap items-start gap-2" data-testid="media-sync">
        <SyncButton kind="profile-media" scope={profileId} label="Fotoğraf/video: Drive'ı kontrol et" size="sm" disabledReason={driveConnected ? null : "Drive bağlı değil."} />
        <SyncButton kind="profile-blank-mockups" scope={profileId} label="Boş mockuplar: Drive'ı kontrol et" size="sm" disabledReason={driveConnected ? null : "Drive bağlı değil."} />
      </div>

      {/* Sabit fotograflar */}
      <div className="space-y-3" data-testid="fixed-photos">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Sabit fotoğraflar</h3>
            <p className="text-xs text-muted-foreground">
              Ölçü tablosu, bakım bilgisi gibi her ilanda aynı kalan görseller; WebP yüklenirse tarayıcıda JPEG’e çevrilir ({uploadedPhotos}/{MAX_FIXED_PHOTOS}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="fixed-pos" className="text-xs">
              Yeri
            </Label>
            <SimpleSelect
              id="fixed-pos"
              className="w-48"
              value={state.fixedPhotosPosition}
              onChange={(v) => void setPosition(v as FixedPhotosPosition)}
              items={FIXED_PHOTO_POSITIONS.map((p) => ({ value: p, label: FIXED_PHOTO_POSITION_LABELS[p] }))}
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
              <ImagePlus /> Fotoğraf ekle
            </Button>
            <DriveImportMedia profileId={profileId} folderId={state.profileFolderId} disabled={busy || !driveConnected} onChange={onChange} />
          </div>
        </div>
        {selPhotos.size > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <span className="tabular-nums">{selPhotos.size} seçili</span>
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteTarget({ kind: "profileMedia", ids: [...selPhotos], title: `${selPhotos.size} fotoğraf silinsin mi?` })}>
              <Trash2 /> Seçilenleri sil
            </Button>
          </div>
        )}
        {state.photos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Henüz sabit fotoğraf yok.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {state.photos.map((p, i) => (
              <li key={p.id} className="space-y-1.5 rounded-lg border p-2" data-testid="fixed-photo">
                <Checkbox checked={selPhotos.has(p.id)} onCheckedChange={(v) => toggle(selPhotos, setSelPhotos, p.id, v === true)} aria-label={`${p.fileName} seç`} />
                <Thumb media={p} />
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs" title={p.fileName}>
                    {i + 1}. {p.fileName}
                  </span>
                  <StatusBadge status={p.status} driveMissing={p.driveMissing} />
                </div>
                <div className="flex items-center gap-1">
                  <Button type="button" size="icon-xs" variant="outline" aria-label="Yukarı taşı" disabled={busy || i === 0} onClick={() => void move("photo", p.id, "up")}>
                    <ArrowUp />
                  </Button>
                  <Button type="button" size="icon-xs" variant="outline" aria-label="Aşağı taşı" disabled={busy || i === state.photos.length - 1} onClick={() => void move("photo", p.id, "down")}>
                    <ArrowDown />
                  </Button>
                  <Button type="button" size="icon-xs" variant="outline" className="ml-auto text-destructive" aria-label="Sil" disabled={busy} onClick={() => remove("photo", p.id, p.fileName)}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Video */}
      <div className="space-y-3 border-t pt-5" data-testid="fixed-video">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Video</h3>
            <p className="text-xs text-muted-foreground">
              Tek video; {VIDEO_MIN_SEC}–{VIDEO_MAX_SEC} saniye, en fazla 100 MB (MP4 veya MOV).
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
              <Film /> Video ekle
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
                {state.video.durationSec != null ? `${Math.round(state.video.durationSec * 10) / 10} sn` : "Süre bilinmiyor"} · {formatBytes(state.video.sizeBytes)}
                {state.video.width && state.video.height ? ` · ${state.video.width}×${state.video.height}` : ""}
              </p>
              {state.video.durationSec != null && !isVideoDurationOk(state.video.durationSec) && (
                <p className="text-xs text-destructive">Süre {VIDEO_MIN_SEC}–{VIDEO_MAX_SEC} sn dışında; Etsy reddeder.</p>
              )}
            </div>
            <StatusBadge status={state.video.status} driveMissing={state.video.driveMissing} />
            <Button type="button" size="icon-sm" variant="outline" className="text-destructive" aria-label="Videoyu sil" disabled={busy} onClick={() => remove("video", state.video!.id, state.video!.fileName)}>
              <Trash2 />
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Video eklenmedi (isteğe bağlı).</p>
        )}
      </div>

      {/* Bos mockup'lar */}
      <div className="space-y-4 border-t pt-5" data-testid="blank-mockups">
        <div>
          <h3 className="text-sm font-semibold">Boş mockup&apos;lar</h3>
          <p className="text-xs text-muted-foreground">
            Boş tişört fotoğrafları. Her biri bir profil rengine bağlıdır ve baskı alanı kutuları (ön / arka / kol) içerir. Her renk için en az 1 mockup gerekir.
          </p>
        </div>
        {profileId && state.mockups.length > 0 && (
          <SyncButton
            kind="profile-blank-mockups"
            scope={profileId}
            label="Dosya adlarını yeni kurala göre düzenle"
            size="sm"
            disabledReason={driveConnected ? null : "Drive bağlı değil."}
          />
        )}

        {colors.length === 0 ? (
          <p className="text-sm text-muted-foreground">Boş mockup&apos;lar bir renge bağlıdır: Varyasyonlar bölümünde bir varyasyonu &quot;renk varyasyonu&quot; olarak işaretleyin ve renklerini ekleyin.</p>
        ) : (
          <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="space-y-1.5">
              <Label htmlFor="mock-color">Renk</Label>
              <SimpleSelect
                id="mock-color"
                className="w-48"
                value={effectiveColor}
                onChange={setMockColor}
                items={colors.map((c) => ({ value: c.value, label: `${c.value} (${c.shade === "light" ? "açık" : "koyu"})` }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mock-gender">Cinsiyet</Label>
              <MultiSelect id="mock-gender" className="w-36" value={mockGenders} onChange={setMockGenders} options={mockupOptions.genders} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mock-placement">Tasarım yeri</Label>
              <MultiSelect id="mock-placement" className="w-40" value={mockPlacements} onChange={setMockPlacements} options={mockupOptions.placements} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mock-view">Görünüm</Label>
              <MultiSelect id="mock-view" className="w-40" value={mockViews} onChange={setMockViews} options={mockupOptions.views} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mock-note">Açıklama (isteğe bağlı)</Label>
              <Input id="mock-note" className="w-48" value={mockNote} maxLength={40} placeholder="Ör. kısa kollu" onChange={(e) => setMockNote(e.target.value)} />
            </div>
            <input
              ref={mockInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              hidden
              data-testid="mockup-input"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void uploadMany("mockup", files, { colorValue: effectiveColor, genders: mockGenders, placements: mockPlacements, views: mockViews, viewNote: mockNote.trim() });
              }}
            />
            <Button type="button" size="sm" disabled={busy || !driveConnected || !effectiveColor} onClick={() => mockInput.current?.click()}>
              <Upload /> Mockup yükle
            </Button>
            <DriveImportMockups profileId={profileId} folderId={state.profileFolderId} colors={colors} options={mockupOptions} disabled={busy || !driveConnected} onChange={onChange} />
          </div>
        )}

        {selMockups.size > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <span className="tabular-nums">{selMockups.size} seçili</span>
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteTarget({ kind: "blankMockup", ids: [...selMockups], title: `${selMockups.size} boş mockup silinsin mi?` })}>
              <Trash2 /> Seçilenleri sil
            </Button>
          </div>
        )}
        {colors.map((c) => {
          const list = state.mockups.filter((m) => m.colorValue === c.value);
          const uploaded = list.filter((m) => m.status === "uploaded").length;
          return (
            <div key={c.value} className="space-y-2" data-testid="mockup-group" data-color={c.value}>
              <div className="flex items-center gap-2 text-sm font-medium">
                <ShadeDot shade={c.shade} /> {c.value}
                <span className="text-xs font-normal text-muted-foreground">({c.shade === "light" ? "açık" : "koyu"} renk)</span>
                {uploaded === 0 && (
                  <span className="flex items-center gap-1 text-xs font-normal text-destructive">
                    <AlertTriangle className="size-3.5" /> Bu renk için boş mockup yok
                  </span>
                )}
              </div>
              {list.length > 0 && (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {list.map((m, i) => (
                    <MockupCard key={m.id} m={m} selected={selMockups.has(m.id)} onSelect={(on) => toggle(selMockups, setSelMockups, m.id, on)} first={i === 0} last={i === list.length - 1} busy={busy} onEdit={() => setEditing(m.id)} onMove={(d) => void move("mockup", m.id, d)} onDelete={() => remove("mockup", m.id, m.fileName)} />
                  ))}
                </ul>
              )}
            </div>
          );
        })}

        {orphanMockups.length > 0 && (
          <div className="space-y-2" data-testid="mockup-orphans">
            <div className="flex items-center gap-2 text-sm font-medium text-destructive">
              <AlertTriangle className="size-4" /> Renk profilde yok
              <span className="text-xs font-normal text-muted-foreground">Bu mockup&apos;ların rengi silinmiş veya yeniden adlandırılmış; düzenleyip yeni bir renk seçin.</span>
            </div>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {orphanMockups.map((m) => (
                <MockupCard key={m.id} m={m} selected={selMockups.has(m.id)} onSelect={(on) => toggle(selMockups, setSelMockups, m.id, on)} first last busy={busy} onEdit={() => setEditing(m.id)} onMove={() => undefined} onDelete={() => remove("mockup", m.id, m.fileName)} />
              ))}
            </ul>
          </div>
        )}
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-1.5 rounded-lg border p-3" data-testid="upload-list" aria-live="polite">
          {uploads.map((u) => (
            <li key={u.key} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="max-w-60 truncate font-medium">{u.name}</span>
              {u.phase === "hata" ? (
                <>
                  <span className="text-destructive">{u.error}</span>
                  {u.canRetry && (
                    <Button type="button" size="xs" variant="outline" onClick={() => void retry(u.key)}>
                      <RefreshCw /> Tekrar dene
                    </Button>
                  )}
                  <Button type="button" size="xs" variant="ghost" onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>
                    Kapat
                  </Button>
                </>
              ) : (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span className="text-muted-foreground">
                    {u.phase}
                    {u.phase === "yükleniyor" ? ` %${u.pct}` : ""}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {pendingUploads > 0 && <p className="text-xs text-muted-foreground">Yükleme sürerken sayfayı kapatmayın.</p>}

      {editingMockup && (
        <MockupEditorDialog
          options={mockupOptions}
          key={editingMockup.id}
          mockup={editingMockup}
          others={state.mockups.filter((m) => m.id !== editingMockup.id)}
          colors={colors}
          onApplied={onChange}
          onClose={() => setEditing(null)}
          onSaved={(s) => {
            onChange(s);
            setEditing(null);
          }}
        />
      )}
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
        <img src={mediaThumbUrl(media.id, 400)} alt={media.fileName} loading="lazy" className="size-full object-contain" onError={() => setBroken(true)} />
      ) : (
        <ImagePlus className="size-6 text-muted-foreground" />
      )}
    </div>
  );
}

function MockupCard({
  m,
  selected,
  onSelect,
  first,
  last,
  busy,
  onEdit,
  onMove,
  onDelete,
}: {
  m: BlankMockupDTO;
  selected: boolean;
  onSelect: (on: boolean) => void;
  first: boolean;
  last: boolean;
  busy: boolean;
  onEdit: () => void;
  onMove: (dir: "up" | "down") => void;
  onDelete: () => void;
}) {
  const roles = m.printAreas.map((a) => PRINT_ROLE_LABELS[a.role]).join(" + ");
  return (
    <li className="space-y-1.5 rounded-lg border p-2" data-testid="mockup-card">
      <Checkbox checked={selected} onCheckedChange={(v) => onSelect(v === true)} aria-label={`${m.fileName} seç`} />
      <button type="button" className="relative block w-full" onClick={onEdit} aria-label={`${m.colorValue} ${m.viewLabel} mockup'ını düzenle`}>
        <Thumb media={m} />
        {m.printAreas.map((a) => (
          <span
            key={a.id}
            className="pointer-events-none absolute border border-primary bg-primary/10"
            style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%` }}
          />
        ))}
      </button>
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-xs font-medium" title={m.fileName}>
          {m.colorValue}
        </span>
        <StatusBadge status={m.status} driveMissing={m.driveMissing} />
      </div>
      <MockupBadges m={m} />
      <p className={cn("text-[11px]", m.printAreas.length === 0 ? "text-destructive" : "text-muted-foreground")}>
        {m.printAreas.length === 0 ? "Baskı kutusu yok" : roles}
      </p>
      <div className="flex items-center gap-1">
        <Button type="button" size="icon-xs" variant="outline" aria-label="Önceki" disabled={busy || first} onClick={() => onMove("up")}>
          <ArrowUp />
        </Button>
        <Button type="button" size="icon-xs" variant="outline" aria-label="Sonraki" disabled={busy || last} onClick={() => onMove("down")}>
          <ArrowDown />
        </Button>
        <Button type="button" size="icon-xs" variant="outline" aria-label="Düzenle" disabled={m.status !== "uploaded"} onClick={onEdit}>
          <Pencil />
        </Button>
        <Button type="button" size="icon-xs" variant="outline" className="ml-auto text-destructive" aria-label="Sil" disabled={busy} onClick={onDelete}>
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

/** "Kutuları diğer mockup'lara uygula": aynı profilin seçilen boş mockup'larının kutuları, düzenlenen kutularla DEĞİŞTİRİLİR (onaylı). */
function ApplyBoxesDialog({
  source,
  areas,
  others,
  onClose,
  onApplied,
}: {
  source: BlankMockupDTO;
  areas: PrintArea[];
  others: BlankMockupDTO[];
  onClose: () => void;
  onApplied: (s: ProfileMediaState) => void;
}) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const withBoxes = others.filter((m) => picked.has(m.id) && m.printAreas.length > 0).length;

  function toggle(id: string, on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function apply() {
    setBusy(true);
    const res = await applyBoxesToMockupsAction(source.id, areas, [...picked]);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Kutular ${res.data.updated} mockup'a uygulandı.`);
    onApplied(res.data.state);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="apply-boxes-dialog">
        <DialogHeader>
          <DialogTitle>Kutuları diğer mockup&apos;lara uygula</DialogTitle>
          <DialogDescription>
            Şu an editördeki {areas.length} kutu (rol, açı, şekil, gölge, boyut ve hizalama dahil; kaydedilmemiş değişiklikler de) seçtiğiniz mockup&apos;lara kopyalanır. Koordinatlar oransal olduğu için
            aynı çekim düzenindeki fotoğraflarda doğrudan oturur.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">{picked.size} seçili</span>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="xs" onClick={() => setPicked(new Set(others.map((m) => m.id)))} disabled={busy}>
              Tümünü seç
            </Button>
            <Button type="button" variant="ghost" size="xs" onClick={() => setPicked(new Set())} disabled={busy}>
              Temizle
            </Button>
          </div>
        </div>
        <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border p-2">
          {others.map((m) => (
            <li key={m.id}>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={picked.has(m.id)} disabled={busy} onChange={(e) => toggle(m.id, e.target.checked)} />
                <span className="truncate">
                  {[m.colorValue, ...m.genders, ...m.placements, ...m.views, ...(m.viewNote ? [m.viewNote] : [])].join(" · ")}
                </span>
                <span className={cn("ml-auto shrink-0 text-xs", m.printAreas.length === 0 ? "text-muted-foreground" : "")}>{m.printAreas.length} kutu</span>
              </label>
            </li>
          ))}
        </ul>
        {withBoxes > 0 && (
          <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> Seçilenlerden {withBoxes} tanesinin mevcut kutuları silinip değiştirilecek.
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Vazgeç
          </Button>
          <Button type="button" onClick={() => void apply()} disabled={busy || picked.size === 0} data-testid="apply-boxes-confirm">
            {busy && <Loader2 className="animate-spin" />} Uygula ({picked.size})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MockupEditorDialog({
  mockup,
  others,
  colors,
  options,
  onClose,
  onSaved,
  onApplied,
}: {
  options: MockupOptionLists;
  mockup: BlankMockupDTO;
  /** Aynı profilin diğer boş mockup'ları (kutu kopyalama hedefleri) */
  others: BlankMockupDTO[];
  colors: ColorOption[];
  onClose: () => void;
  onSaved: (s: ProfileMediaState) => void;
  /** Kutular başka mockup'lara uygulandı: yeni medya durumu (editör açık kalır) */
  onApplied: (s: ProfileMediaState) => void;
}) {
  const [applyOpen, setApplyOpen] = useState(false);
  const [areas, setAreas] = useState<PrintArea[]>(mockup.printAreas);
  const [genders, setGenders] = useState(mockup.genders);
  const [placements, setPlacements] = useState(mockup.placements);
  const [views, setViews] = useState(mockup.views);
  const [note, setNote] = useState(mockup.viewNote);
  const [color, setColor] = useState(mockup.colorValue);
  const [saving, setSaving] = useState(false);
  const colorKnown = colors.some((c) => c.value === color);
  const items = colorKnown ? colors : [{ value: color, shade: "light" as const }, ...colors];
  const same = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);
  const dirty = !same(genders, mockup.genders) || !same(placements, mockup.placements) || !same(views, mockup.views) || note.trim() !== mockup.viewNote || color !== mockup.colorValue || JSON.stringify(areas) !== JSON.stringify(mockup.printAreas);

  async function save() {
    if (!colorKnown) {
      toast.error("Renk profilde yok; geçerli bir renk seçin.");
      return;
    }
    setSaving(true);
    const res = await updateMockupAction(mockup.id, { colorValue: color, genders, placements, views, viewNote: note.trim(), printAreas: areas });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Mockup kaydedildi.");
    onSaved(res.data);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl" data-testid="mockup-dialog">
        <DialogHeader>
          <DialogTitle>Baskı alanlarını düzenle</DialogTitle>
          <DialogDescription>
            Bir fotoğrafta birden fazla kutu olabilir (ör. ön + arka veya ön + kol). Koordinatlar görsele göre oransaldır.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-color">Renk</Label>
            <SimpleSelect
              id="edit-color"
              className="w-52"
              value={color}
              onChange={setColor}
              items={items.map((c) => ({ value: c.value, label: colors.some((x) => x.value === c.value) ? `${c.value} (${c.shade === "light" ? "açık" : "koyu"})` : `${c.value} — Renk profilde yok` }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-gender">Cinsiyet</Label>
            <MultiSelect id="edit-gender" className="w-40" value={genders} onChange={setGenders} options={optionsWith(options.genders, mockup.genders)} />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="edit-placement">Tasarım yeri</Label>
              <button
                type="button"
                className="text-xs text-primary hover:underline disabled:opacity-50"
                disabled={areas.length === 0}
                onClick={() => setPlacements(suggestPlacements(areas.map((a) => a.role), options.placements))}
                data-testid="suggest-placements"
              >
                Kutulardan öner
              </button>
            </div>
            <MultiSelect id="edit-placement" className="w-44" value={placements} onChange={setPlacements} options={optionsWith(options.placements, mockup.placements)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-view">Görünüm</Label>
            <MultiSelect id="edit-view" className="w-44" value={views} onChange={setViews} options={optionsWith(options.views, mockup.views)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-note">Açıklama (isteğe bağlı)</Label>
            <Input id="edit-note" className="w-52" value={note} maxLength={40} onChange={(e) => setNote(e.target.value)} />
          </div>
          {!colorKnown && (
            <p className="flex items-center gap-1 text-xs text-destructive">
              <AlertTriangle className="size-3.5" /> Renk profilde yok
            </p>
          )}
        </div>
        <MockupBoxEditor imageUrl={mediaThumbUrl(mockup.id, 1600)} fallbackAspect={mockup.width && mockup.height ? mockup.width / mockup.height : 0.8} areas={areas} onChange={setAreas} viewLabel={views.join(" ")} />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="sm:mr-auto"
            onClick={() => setApplyOpen(true)}
            disabled={saving || others.length === 0}
            title={others.length === 0 ? "Profilde başka boş mockup yok" : "Bu kutuları aynı profilin diğer boş mockup'larına kopyala"}
            data-testid="apply-boxes"
          >
            <CopyCheck /> Kutuları diğer mockup&apos;lara uygula
          </Button>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {dirty ? "Vazgeç" : "Kapat"}
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving || !dirty} data-testid="save-boxes">
            {saving ? "Kaydediliyor..." : "Kaydet"}
          </Button>
        </DialogFooter>
        {applyOpen && <ApplyBoxesDialog source={mockup} areas={areas} others={others} onClose={() => setApplyOpen(false)} onApplied={onApplied} />}
      </DialogContent>
    </Dialog>
  );
}
