import "server-only";
import { categoryIdOfModels, ensureFeatureFolder } from "@/lib/drive/feature-folders";
import { profileModelIds } from "@/lib/brand-catalog/multi-profile";
import { prisma } from "@/lib/db";
import {
  DriveError,
  createResumableUpload,
  ensureFolderPath,
  getConnectionInfo,
  getFile,
  getUploadedFile,
  renameFile,
  trashFile,
} from "@/lib/drive";
import { UploadError, errorMessage as message } from "@/lib/uploads/core";
import { getLinkedMockupDTOs } from "@/lib/mockup-library/service";
import {
  FIXED_PHOTO_POSITIONS,
  IMAGE_MIME_TYPES,
  MAX_FIXED_PHOTOS,
  MEDIA_FOLDER_NAMES,
  VIDEO_MIME_TYPES,
  nextSeq,
  photoFileName,
  sanitizeName,
  videoFileName,
  type FixedPhotosPosition,
  type MediaKind,
  type MediaStatus,
  type PrepareMediaInput,
  type ProfileMediaDTO,
  type ProfileMediaState,
} from "./types";
import { prepareMediaSchema } from "./types";

export { UploadError };

type MediaRow = Awaited<ReturnType<typeof prisma.profileMedia.findFirstOrThrow>>;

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

/** Profilin tum medyasi (sayfa ve eylem sonuclari icin). Profil yoksa null. */
export async function getProfileMediaState(profileId: string): Promise<ProfileMediaState | null> {
  const profile = await prisma.listingProfile.findUnique({
    where: { id: profileId },
    select: {
      driveFolderId: true,
      fixedPhotosPosition: true,
      media: { orderBy: [{ rank: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!profile) return null;
  const media = profile.media.map(mediaDTO);
  return {
    profileFolderId: profile.driveFolderId,
    fixedPhotosPosition: profile.fixedPhotosPosition === "before" ? "before" : "after",
    photos: media.filter((m) => m.kind === "photo"),
    video: media.find((m) => m.kind === "video") ?? null,
    mockups: await getLinkedMockupDTOs(profileId),
  };
}

// --- Drive klasorleri ------------------------------------------------------------------

/** Drive klasor adi: profil adi, yasak karakterlerden arindirilmis. */
export function profileFolderName(name: string): string {
  return sanitizeName(name, 120) || "Profil";
}

/** `JVS - Listing Tool/Profiles/<Profil adı>` klasorunu bulur/olusturur ve profile yazar. */
export async function ensureProfileFolder(profileId: string): Promise<string> {
  const profile = await prisma.listingProfile.findUnique({ where: { id: profileId }, select: { id: true, name: true, driveFolderId: true, catalogStyle: true, catalogModels: true } });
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
    // <kok>/<ana tur>/Profiles: profilin (ilk) modelinin ana turu
    const profilesId = await ensureFeatureFolder("profiles", await categoryIdOfModels(profileModelIds(profile)));
    const folder = await ensureFolderPath(profilesId, profileFolderName(profile.name));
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
 * Dosya baytlari sunucudan gecmez.
 */
export async function prepareMedia(raw: PrepareMediaInput, origin: string): Promise<PreparedMedia> {
  const parsed = prepareMediaSchema.safeParse(raw);
  if (!parsed.success) throw new UploadError(parsed.error.issues[0]?.message ?? "Geçersiz dosya.");
  const v = parsed.data;
  await assertConnected();

  const profile = await prisma.listingProfile.findUnique({ where: { id: v.profileId }, select: { id: true } });
  if (!profile) throw new UploadError("Profil bulunamadı.");

  const isVideo = v.kind === "video";
  let fileName: string;
  let rank: number;
  const folder = "fixed" as const;

  {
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
  }

  const folderId = await ensureSubfolder(profile.id, folder);

  const common = { profileId: profile.id, fileName, originalName: v.name.slice(0, 255), mimeType: v.mimeType, sizeBytes: v.size, rank, status: "pending" };
  const row = await prisma.profileMedia.create({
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
  await prisma.profileMedia.deleteMany({ where: { id } });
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
  const row = await prisma.profileMedia.findUnique({ where: { id } });
  if (!row || row.kind !== kind) throw new UploadError("Dosya kaydı bulunamadı.");
  return row;
}

async function setStatus(kind: MediaKind, id: string, data: { status: string; driveFileId?: string }, onlyIfNotUploaded = false): Promise<void> {
  const where = onlyIfNotUploaded ? { id, status: { not: "uploaded" } } : { id };
  await prisma.profileMedia.updateMany({ where, data });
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
    folderId = await ensureSubfolder(row.profileId, "fixed");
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
    await prisma.profileMedia.update({ where: { id }, data: { status: "uploaded", driveFileId: meta.id } });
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
  const folderId = await ensureSubfolder(row.profileId, "fixed");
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

/** Sabit fotograflari profil icinde bir sira yukari/asagi tasir. */
export async function moveMedia(kind: "photo", id: string, dir: "up" | "down"): Promise<ProfileMediaState> {
  const row = await load(kind, id);
  const group = await prisma.profileMedia.findMany({
    where: { profileId: row.profileId, kind: "photo" },
    orderBy: [{ rank: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  const ids = reorder(group.map((g) => g.id), id, dir);
  await prisma.$transaction(ids.map((gid, i) => prisma.profileMedia.update({ where: { id: gid }, data: { rank: i + 1 } })));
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

export async function setFixedPhotosPosition(profileId: string, position: FixedPhotosPosition): Promise<ProfileMediaState> {
  if (!FIXED_PHOTO_POSITIONS.includes(position)) throw new UploadError("Geçersiz konum.");
  const res = await prisma.listingProfile.updateMany({ where: { id: profileId }, data: { fixedPhotosPosition: position } });
  if (res.count === 0) throw new UploadError("Profil bulunamadı.");
  return (await getProfileMediaState(profileId))!;
}

/** Kucuk resim yolu icin: kimlikten Drive dosyasi (profil medyasi veya kutuphane bos mockup). */
export async function getMediaDriveInfo(id: string): Promise<{ driveFileId: string; mimeType: string } | null> {
  const m = await prisma.profileMedia.findUnique({ where: { id }, select: { driveFileId: true, mimeType: true, kind: true } });
  if (m) return m.driveFileId && m.kind === "photo" ? { driveFileId: m.driveFileId, mimeType: m.mimeType } : null;
  const b = await prisma.libraryMockup.findUnique({ where: { id }, select: { driveFileId: true, mimeType: true } });
  if (b) return b.driveFileId ? { driveFileId: b.driveFileId, mimeType: b.mimeType } : null;
  // Katalog modelinin sabit gorseli (size chart, color chart...)
  const mm = await prisma.modelMedia.findUnique({ where: { id }, select: { driveFileId: true, mimeType: true } });
  return mm?.driveFileId ? { driveFileId: mm.driveFileId, mimeType: mm.mimeType } : null;
}

/** Profil alt klasoru (Sabit gorseller): yoksa olusturur. Ice aktarma icin. */
export async function ensureMediaSubfolder(profileId: string, which: "fixed"): Promise<string> {
  return ensureSubfolder(profileId, which);
}
