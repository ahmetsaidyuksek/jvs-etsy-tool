import "server-only";
import { prisma } from "@/lib/db";
import {
  DriveError,
  createResumableUpload,
  ensureFolderPath,
  ensureRootFolder,
  getConnectionInfo,
  getFile,
  getUploadedFile,
  renameFile,
  trashFile,
} from "@/lib/drive";
import { copyBoxesForTarget, validBoxCopyTargets } from "@/lib/copy/plan";
import { sanitizePrintAreas, parsePrintAreas, type PrintArea } from "@/lib/mockups/geometry";
import { UploadError, errorMessage as message } from "@/lib/uploads/core";
import { parseColorOptions } from "@/lib/profiles/types";
import {
  FIXED_PHOTO_POSITIONS,
  IMAGE_MIME_TYPES,
  MAX_BLANK_MOCKUPS,
  MAX_FIXED_PHOTOS,
  MEDIA_FOLDER_NAMES,
  PROFILES_FOLDER_NAME,
  VIDEO_MIME_TYPES,
  mockupFileName,
  mockupFieldsOf,
  viewLabelOf,
  MAX_VIEW_LENGTH,
  uniqueFileName,
  nextSeq,
  photoFileName,
  sanitizeName,
  videoFileName,
  type BlankMockupDTO,
  type FixedPhotosPosition,
  type MediaKind,
  type MediaStatus,
  type PrepareMediaInput,
  type ProfileMediaDTO,
  type ProfileMediaState,
} from "./types";
import { prepareMediaSchema } from "./types";
import { cleanSelection } from "./options";

export { UploadError };

type MediaRow = Awaited<ReturnType<typeof prisma.profileMedia.findFirstOrThrow>>;
type MockupRow = Awaited<ReturnType<typeof prisma.blankMockup.findFirstOrThrow>>;

async function assertConnected(): Promise<void> {
  if (!(await getConnectionInfo())) throw new UploadError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
}

// --- DTO -----------------------------------------------------------------------------

function mediaDTO(r: MediaRow): ProfileMediaDTO {
  return {
    id: r.id,
    kind: r.kind === "video" ? "video" : "photo",
    fileName: r.fileName,
    originalName: r.originalName,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    width: r.width,
    height: r.height,
    durationSec: r.durationSec,
    rank: r.rank,
    status: r.status as MediaStatus,
    driveMissing: r.status === "failed" && Boolean(r.driveFileId),
  };
}

function mockupDTO(r: MockupRow): BlankMockupDTO {
  const f = mockupFieldsOf(r);
  return {
    id: r.id,
    colorValue: r.colorValue,
    viewLabel: r.viewLabel || viewLabelOf(f.views),
    genders: [...f.genders],
    placements: [...f.placements],
    views: [...f.views],
    viewNote: r.viewNote,
    rank: r.rank,
    fileName: r.fileName,
    originalName: r.originalName,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    width: r.width,
    height: r.height,
    status: r.status as MediaStatus,
    driveMissing: r.status === "failed" && Boolean(r.driveFileId),
    printAreas: parsePrintAreas(r.printAreas),
  };
}

/** Profilin tum medyasi (sayfa ve eylem sonuclari icin). Profil yoksa null. */
export async function getProfileMediaState(profileId: string): Promise<ProfileMediaState | null> {
  const profile = await prisma.listingProfile.findUnique({
    where: { id: profileId },
    select: {
      driveFolderId: true,
      fixedPhotosPosition: true,
      media: { orderBy: [{ rank: "asc" }, { createdAt: "asc" }] },
      blankMockups: { orderBy: [{ rank: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!profile) return null;
  const media = profile.media.map(mediaDTO);
  return {
    profileFolderId: profile.driveFolderId,
    fixedPhotosPosition: profile.fixedPhotosPosition === "before" ? "before" : "after",
    photos: media.filter((m) => m.kind === "photo"),
    video: media.find((m) => m.kind === "video") ?? null,
    mockups: profile.blankMockups.map(mockupDTO),
  };
}

// --- Drive klasorleri ------------------------------------------------------------------

/** Drive klasor adi: profil adi, yasak karakterlerden arindirilmis. */
export function profileFolderName(name: string): string {
  return sanitizeName(name, 120) || "Profil";
}

/** `Etsy Tasarımları/_Profiller/<Profil adı>` klasorunu bulur/olusturur ve profile yazar. */
export async function ensureProfileFolder(profileId: string): Promise<string> {
  const profile = await prisma.listingProfile.findUnique({ where: { id: profileId }, select: { id: true, name: true, driveFolderId: true } });
  if (!profile) throw new UploadError("Profil bulunamadı.");
  try {
    if (profile.driveFolderId) {
      try {
        const f = await getFile(profile.driveFolderId, "id,trashed");
        if (!f.trashed) return profile.driveFolderId;
      } catch (err) {
        if (!(err instanceof DriveError && err.status === 404)) throw err;
      }
    }
    const root = await ensureRootFolder();
    const profiles = await ensureFolderPath(root.id, PROFILES_FOLDER_NAME);
    const folder = await ensureFolderPath(profiles.id, profileFolderName(profile.name));
    await prisma.listingProfile.update({ where: { id: profile.id }, data: { driveFolderId: folder.id } });
    return folder.id;
  } catch (err) {
    throw new UploadError(message(err, "Profil klasörü hazırlanamadı."));
  }
}

async function ensureSubfolder(profileId: string, which: keyof typeof MEDIA_FOLDER_NAMES): Promise<string> {
  const parent = await ensureProfileFolder(profileId);
  try {
    return (await ensureFolderPath(parent, MEDIA_FOLDER_NAMES[which])).id;
  } catch (err) {
    throw new UploadError(message(err, "Alt klasör hazırlanamadı."));
  }
}

/** Profil yeniden adlandirilinca Drive klasorunu da adlandirir (en iyi caba; hata yutulur). */
export async function renameProfileFolder(driveFolderId: string, newName: string): Promise<void> {
  try {
    if (!(await getConnectionInfo())) return;
    await renameFile(driveFolderId, profileFolderName(newName));
  } catch {
    // Drive'daki ad sonradan elle duzeltilebilir; profil adi degisikligi basarisiz olmaz.
  }
}

/** Profil silinince Drive klasorunu COPE tasir (kalici silme yok; en iyi caba). */
export async function trashProfileFolder(driveFolderId: string): Promise<void> {
  try {
    if (!(await getConnectionInfo())) return;
    await trashFile(driveFolderId);
  } catch {
    // Klasor zaten yok/cope olabilir; silme islemi engellenmez.
  }
}

// --- Yukleme hazirligi ---------------------------------------------------------------------

export type PreparedMedia = { id: string; kind: MediaKind; fileName: string; uploadUrl: string };

/**
 * Tek dosya icin satir (pending) + Drive resumable oturumu acar. Limitler: sabit foto <= 19, tek video (5-15 sn),
 * profil basina <= 60 mockup. Dosya baytlari sunucudan gecmez.
 */
export async function prepareMedia(raw: PrepareMediaInput, origin: string): Promise<PreparedMedia> {
  const parsed = prepareMediaSchema.safeParse(raw);
  if (!parsed.success) throw new UploadError(parsed.error.issues[0]?.message ?? "Geçersiz dosya.");
  const v = parsed.data;
  await assertConnected();

  const profile = await prisma.listingProfile.findUnique({ where: { id: v.profileId }, select: { id: true, colorOptions: true } });
  if (!profile) throw new UploadError("Profil bulunamadı.");

  const isVideo = v.kind === "video";
  const sel = { genders: cleanSelection(v.genders ?? []), placements: cleanSelection(v.placements ?? []), views: cleanSelection(v.views ?? []) };
  let fileName: string;
  let rank: number;
  let folder: "fixed" | "mockups";

  if (v.kind === "mockup") {
    const colors = parseColorOptions(profile.colorOptions).map((c) => c.value);
    if (!colors.includes(v.colorValue!)) throw new UploadError("Bu renk profilde yok.");
    const existing = await prisma.blankMockup.findMany({ where: { profileId: profile.id }, select: { fileName: true, rank: true, colorValue: true } });
    if (existing.length >= MAX_BLANK_MOCKUPS) throw new UploadError(`Bir profilde en fazla ${MAX_BLANK_MOCKUPS} boş mockup olabilir.`);
    fileName = uniqueFileName(
      mockupFileName({ colorValue: v.colorValue!, genders: sel.genders, placements: sel.placements, views: sel.views, viewNote: v.viewNote ?? "" }, v.mimeType),
      existing.map((e) => e.fileName),
    );
    rank = Math.max(0, ...existing.filter((e) => e.colorValue === v.colorValue).map((e) => e.rank)) + 1;
    folder = "mockups";
  } else {
    const existing = await prisma.profileMedia.findMany({ where: { profileId: profile.id }, select: { kind: true, fileName: true, rank: true } });
    if (isVideo) {
      if (existing.some((e) => e.kind === "video")) throw new UploadError("Profilde zaten bir video var; önce onu silin (Etsy tek video kabul eder).");
      fileName = videoFileName(v.mimeType);
    } else {
      const photos = existing.filter((e) => e.kind === "photo");
      if (photos.length >= MAX_FIXED_PHOTOS) {
        throw new UploadError(`En fazla ${MAX_FIXED_PHOTOS} sabit fotoğraf eklenebilir (Etsy ilan başına 20 görsel; en az 1 mockup'a yer kalmalı).`);
      }
      const seq = nextSeq(photos.map((e) => e.fileName), (n) => photoFileName(n, v.mimeType));
      fileName = photoFileName(seq, v.mimeType);
    }
    rank = Math.max(0, ...existing.filter((e) => e.kind === (isVideo ? "video" : "photo")).map((e) => e.rank)) + 1;
    folder = "fixed";
  }

  const folderId = await ensureSubfolder(profile.id, folder);

  const common = { profileId: profile.id, fileName, originalName: v.name.slice(0, 255), mimeType: v.mimeType, sizeBytes: v.size, rank, status: "pending" };
  const row =
    v.kind === "mockup"
      ? await prisma.blankMockup.create({
          data: { ...common, colorValue: v.colorValue!, viewLabel: viewLabelOf(sel.views), viewNote: v.viewNote ?? "", genders: JSON.stringify(sel.genders), placements: JSON.stringify(sel.placements), views: JSON.stringify(sel.views), width: v.width ?? null, height: v.height ?? null },
        })
      : await prisma.profileMedia.create({
          data: { ...common, kind: v.kind, width: v.width ?? null, height: v.height ?? null, durationSec: isVideo ? (v.durationSec ?? null) : null },
        });

  try {
    const { uploadUrl } = await createResumableUpload({
      name: fileName,
      parentId: folderId,
      mimeType: v.mimeType,
      size: v.size,
      origin,
      allowedMimeTypes: isVideo ? VIDEO_MIME_TYPES : IMAGE_MIME_TYPES,
    });
    return { id: row.id, kind: v.kind, fileName, uploadUrl };
  } catch (err) {
    await deleteRowOnly(v.kind, row.id);
    throw new UploadError(message(err, "Yükleme oturumu açılamadı."));
  }
}

async function deleteRowOnly(kind: MediaKind, id: string): Promise<void> {
  if (kind === "mockup") await prisma.blankMockup.deleteMany({ where: { id } });
  else await prisma.profileMedia.deleteMany({ where: { id } });
}

type Loaded = {
  id: string;
  profileId: string;
  status: string;
  driveFileId: string | null;
  sizeBytes: number;
  mimeType: string;
  fileName: string;
};

async function load(kind: MediaKind, id: string): Promise<Loaded> {
  const row = kind === "mockup" ? await prisma.blankMockup.findUnique({ where: { id } }) : await prisma.profileMedia.findUnique({ where: { id } });
  if (!row || (kind !== "mockup" && (row as MediaRow).kind !== kind)) throw new UploadError("Dosya kaydı bulunamadı.");
  return row;
}

async function setStatus(kind: MediaKind, id: string, data: { status: string; driveFileId?: string }, onlyIfNotUploaded = false): Promise<void> {
  const where = onlyIfNotUploaded ? { id, status: { not: "uploaded" } } : { id };
  if (kind === "mockup") await prisma.blankMockup.updateMany({ where, data });
  else await prisma.profileMedia.updateMany({ where, data });
}

/** Yuklenen dosyayi Drive'dan dogrular (ust klasor + boyut) ve satiri "uploaded" yapar. */
export async function completeMedia(kind: MediaKind, id: string, driveFileId: string): Promise<ProfileMediaState> {
  await assertConnected();
  const row = await load(kind, id);
  if (row.status === "uploaded" && row.driveFileId === driveFileId) return (await getProfileMediaState(row.profileId))!;

  const fail = async (msg: string): Promise<never> => {
    await setStatus(kind, id, { status: "failed" }, true);
    throw new UploadError(msg);
  };

  let folderId: string;
  try {
    folderId = await ensureSubfolder(row.profileId, kind === "mockup" ? "mockups" : "fixed");
  } catch (err) {
    return fail(message(err, "Profil klasörü bulunamadı."));
  }
  let meta;
  try {
    meta = await getUploadedFile(driveFileId);
  } catch (err) {
    return fail(message(err, "Yüklenen dosya doğrulanamadı."));
  }
  if (!meta.parents?.includes(folderId)) return fail("Dosya beklenen klasörde değil.");
  if (Number(meta.size) !== row.sizeBytes) return fail("Dosya boyutu beklenenle eşleşmiyor; yükleme eksik olabilir.");

  try {
    if (kind === "mockup") await prisma.blankMockup.update({ where: { id }, data: { status: "uploaded", driveFileId: meta.id } });
    else await prisma.profileMedia.update({ where: { id }, data: { status: "uploaded", driveFileId: meta.id } });
  } catch {
    return fail("Dosya kaydedilemedi (bu Drive dosyası başka bir kayda bağlı olabilir).");
  }
  return (await getProfileMediaState(row.profileId))!;
}

export async function failMedia(kind: MediaKind, id: string): Promise<void> {
  await setStatus(kind, id, { status: "failed" }, true);
}

/** Basarisiz dosya icin yeni bir resumable oturum acar (ayni satir). */
export async function retryMedia(kind: MediaKind, id: string, origin: string): Promise<{ uploadUrl: string }> {
  await assertConnected();
  const row = await load(kind, id);
  if (row.status === "uploaded") throw new UploadError("Bu dosya zaten yüklenmiş.");
  const folderId = await ensureSubfolder(row.profileId, kind === "mockup" ? "mockups" : "fixed");
  try {
    const { uploadUrl } = await createResumableUpload({
      name: row.fileName,
      parentId: folderId,
      mimeType: row.mimeType,
      size: row.sizeBytes,
      origin,
      allowedMimeTypes: kind === "video" ? VIDEO_MIME_TYPES : IMAGE_MIME_TYPES,
    });
    await setStatus(kind, id, { status: "pending" });
    return { uploadUrl };
  } catch (err) {
    throw new UploadError(message(err, "Yükleme oturumu açılamadı."));
  }
}

// --- Duzenleme -----------------------------------------------------------------------------

/** Dosyayi siler: Drive dosyasi COPE tasinir (kalici silme yok), satir silinir. */
export async function deleteMedia(kind: MediaKind, id: string): Promise<ProfileMediaState> {
  const row = await load(kind, id);
  if (row.driveFileId) {
    try {
      await trashFile(row.driveFileId);
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) {
        throw new UploadError(`Drive dosyası çöpe taşınamadı: ${message(err, "bilinmeyen hata")}`);
      }
    }
  }
  await deleteRowOnly(kind, id);
  return (await getProfileMediaState(row.profileId))!;
}

/** Ayni grup icinde (foto: profil; mockup: profil + renk) bir sira yukari/asagi tasir. */
export async function moveMedia(kind: "photo" | "mockup", id: string, dir: "up" | "down"): Promise<ProfileMediaState> {
  const row = await load(kind, id);
  if (kind === "mockup") {
    const me = await prisma.blankMockup.findUniqueOrThrow({ where: { id } });
    const group = await prisma.blankMockup.findMany({
      where: { profileId: row.profileId, colorValue: me.colorValue },
      orderBy: [{ rank: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    const ids = reorder(group.map((g) => g.id), id, dir);
    await prisma.$transaction(ids.map((gid, i) => prisma.blankMockup.update({ where: { id: gid }, data: { rank: i + 1 } })));
  } else {
    const group = await prisma.profileMedia.findMany({
      where: { profileId: row.profileId, kind: "photo" },
      orderBy: [{ rank: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    const ids = reorder(group.map((g) => g.id), id, dir);
    await prisma.$transaction(ids.map((gid, i) => prisma.profileMedia.update({ where: { id: gid }, data: { rank: i + 1 } })));
  }
  return (await getProfileMediaState(row.profileId))!;
}

export function reorder(ids: string[], id: string, dir: "up" | "down"): string[] {
  const i = ids.indexOf(id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const next = [...ids];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export type MockupPatch = { colorValue?: string; genders?: string[]; placements?: string[]; views?: string[]; viewNote?: string; printAreas?: PrintArea[] };

/** Mockup'in rengini/gorunum adini/baski alanlarini gunceller. Renk/gorunum degisirse Drive dosya adi da (en iyi caba) guncellenir. */
export async function updateMockup(id: string, patch: MockupPatch): Promise<ProfileMediaState> {
  const row = await prisma.blankMockup.findUnique({ where: { id }, include: { profile: { select: { colorOptions: true } } } });
  if (!row) throw new UploadError("Mockup bulunamadı.");
  const data: { colorValue?: string; viewLabel?: string; genders?: string; placements?: string; views?: string; viewNote?: string; printAreas?: string; fileName?: string } = {};
  if (patch.colorValue !== undefined) {
    if (!parseColorOptions(row.profile.colorOptions).some((c) => c.value === patch.colorValue)) throw new UploadError("Bu renk profilde yok.");
    data.colorValue = patch.colorValue;
  }
  const selections = { genders: undefined as string[] | undefined, placements: undefined as string[] | undefined, views: undefined as string[] | undefined };
  for (const k of ["genders", "placements", "views"] as const) {
    const raw = patch[k];
    if (raw === undefined) continue;
    const list = cleanSelection(raw);
    if (list.length > 10 || list.some((x) => x.length > MAX_VIEW_LENGTH)) throw new UploadError("Seçimler en fazla 10 değer ve 40 karakter olabilir.");
    selections[k] = list;
    data[k] = JSON.stringify(list);
  }
  if (selections.views) data.viewLabel = viewLabelOf(selections.views);
  if (patch.viewNote !== undefined) {
    const note = patch.viewNote.trim();
    if (note.length > MAX_VIEW_LENGTH) throw new UploadError(`Açıklama en fazla ${MAX_VIEW_LENGTH} karakter olmalı.`);
    data.viewNote = note;
  }
  if (patch.printAreas !== undefined) data.printAreas = JSON.stringify(sanitizePrintAreas(patch.printAreas));

  const renamed = data.colorValue !== undefined || selections.genders !== undefined || selections.placements !== undefined || selections.views !== undefined || data.viewNote !== undefined;
  if (renamed) {
    const siblings = await prisma.blankMockup.findMany({ where: { profileId: row.profileId, NOT: { id } }, select: { fileName: true } });
    const color = data.colorValue ?? row.colorValue;
    const cur = mockupFieldsOf(row);
    const parts = {
      colorValue: color,
      genders: selections.genders ?? cur.genders,
      placements: selections.placements ?? cur.placements,
      views: selections.views ?? cur.views,
      viewNote: data.viewNote ?? row.viewNote,
    };
    data.fileName = uniqueFileName(mockupFileName(parts, row.mimeType), siblings.map((s) => s.fileName));
  }
  await prisma.blankMockup.update({ where: { id }, data });
  if (data.fileName && row.driveFileId) {
    try {
      await renameFile(row.driveFileId, data.fileName);
    } catch {
      // Drive adi eski kalir; uygulama driveFileId ile calisir.
    }
  }
  return (await getProfileMediaState(row.profileId))!;
}

/**
 * Bir bos mockup'in baski kutularini ayni profilin secilen diger bos mockup'larina uygular: hedeflerin kutulari TAMAMEN
 * degistirilir (rol, aci, dortgen/quad, golge, kirisiklik, boyut/mini, hiza dahil). Koordinatlar oransal oldugu icin dogrudan kopyalanir.
 * Kaynak kutular `areas` ile gelir (editorde kaydedilmemis degisiklikler dahil). Guncellenen hedef sayisini doner.
 */
export async function applyBoxesToMockups(sourceId: string, areas: PrintArea[], targetIds: string[]): Promise<{ state: ProfileMediaState; updated: number }> {
  const source = await prisma.blankMockup.findUnique({ where: { id: sourceId }, select: { profileId: true } });
  if (!source) throw new UploadError("Mockup bulunamadı.");
  const siblings = await prisma.blankMockup.findMany({ where: { profileId: source.profileId }, select: { id: true } });
  const valid = validBoxCopyTargets(sourceId, targetIds, new Set(siblings.map((s) => s.id)));
  if (valid.length === 0) throw new UploadError("Geçerli hedef mockup seçilmedi.");
  await prisma.$transaction(
    valid.map((id) => prisma.blankMockup.update({ where: { id }, data: { printAreas: JSON.stringify(copyBoxesForTarget(areas)) } })),
  );
  return { state: (await getProfileMediaState(source.profileId))!, updated: valid.length };
}

export async function setFixedPhotosPosition(profileId: string, position: FixedPhotosPosition): Promise<ProfileMediaState> {
  if (!FIXED_PHOTO_POSITIONS.includes(position)) throw new UploadError("Geçersiz konum.");
  const res = await prisma.listingProfile.updateMany({ where: { id: profileId }, data: { fixedPhotosPosition: position } });
  if (res.count === 0) throw new UploadError("Profil bulunamadı.");
  return (await getProfileMediaState(profileId))!;
}

/** Kucuk resim yolu icin: kimlikten Drive dosyasi (profil medyasi veya bos mockup). */
export async function getMediaDriveInfo(id: string): Promise<{ driveFileId: string; mimeType: string } | null> {
  const m = await prisma.profileMedia.findUnique({ where: { id }, select: { driveFileId: true, mimeType: true, kind: true } });
  if (m) return m.driveFileId && m.kind === "photo" ? { driveFileId: m.driveFileId, mimeType: m.mimeType } : null;
  const b = await prisma.blankMockup.findUnique({ where: { id }, select: { driveFileId: true, mimeType: true } });
  return b?.driveFileId ? { driveFileId: b.driveFileId, mimeType: b.mimeType } : null;
}

/** Profil alt klasoru (Sabit gorseller / Bos mockuplar): yoksa olusturur. Ice aktarma icin. */
export async function ensureMediaSubfolder(profileId: string, which: "fixed" | "mockups"): Promise<string> {
  return ensureSubfolder(profileId, which);
}
