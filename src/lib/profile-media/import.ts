import "server-only";
import { prisma } from "@/lib/db";
import { DriveError, getConnectionInfo, getFile, moveFile, renameFile } from "@/lib/drive";
import { UploadError, errorMessage as message } from "@/lib/uploads/core";
import { checkMediaLimits, checkPickedVideoDuration, classifyPicked } from "./import-plan";
import { ensureMediaSubfolder } from "./service";
import { driveIdSchema, nextSeq, photoFileName, sanitizeName, videoFileName } from "./types";

const FIELDS = "id,name,mimeType,size,trashed,parents,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis)";

export type PickedMeta = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  trashed?: boolean;
  parents?: string[];
  imageMediaMetadata?: { width?: number; height?: number };
  videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string | number };
};

export async function readPicked(driveFileId: string): Promise<PickedMeta> {
  if (!driveIdSchema.safeParse(driveFileId).success) throw new UploadError("Geçersiz Drive kimliği.");
  try {
    const f = (await getFile(driveFileId, FIELDS)) as unknown as PickedMeta;
    if (f.trashed) throw new UploadError(`"${f.name}" Drive'da çöpte.`);
    return f;
  } catch (err) {
    if (err instanceof DriveError && err.status === 404) throw new UploadError("Dosya Drive'da bulunamadı veya uygulamanın erişimi yok.");
    throw err;
  }
}

export async function alreadyLinked(driveFileId: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    prisma.libraryMockup.findUnique({ where: { driveFileId }, select: { id: true } }),
    prisma.profileMedia.findUnique({ where: { driveFileId }, select: { id: true } }),
  ]);
  return Boolean(a || b);
}

/** Yeniden adlandir + (istenirse) tasi; en iyi caba, hatalar uyari olur. */
export async function tidy(meta: PickedMeta, newName: string, folderId: string | null, warnings: string[]): Promise<void> {
  try {
    if (meta.name !== newName) await renameFile(meta.id, newName);
  } catch (err) {
    warnings.push(`"${meta.name}" Drive'da yeniden adlandırılamadı: ${message(err, "hata")}`);
  }
  if (folderId && !meta.parents?.includes(folderId)) {
    try {
      const old = meta.parents?.[0];
      if (!old) throw new UploadError("mevcut klasör bilinmiyor");
      await moveFile(meta.id, folderId, old);
    } catch (err) {
      warnings.push(`"${newName}" klasöre taşınamadı: ${message(err, "hata")}`);
    }
  }
}

export type ImportResult = { added: number; warnings: string[]; errors: string[] };

/** Picker ile secilen foto/videoyu profilin sabit medyasi olarak kaydeder (limitler: foto <= 19, tek video 5-15 sn). */
export async function importProfileMedia(input: { profileId: string; driveFileIds: string[]; moveIntoFolder: boolean }): Promise<ImportResult> {
  if (!(await getConnectionInfo())) throw new UploadError("Google Drive bağlı değil. Ayarlar'dan bağlanın.");
  const profile = await prisma.listingProfile.findUnique({ where: { id: input.profileId }, select: { id: true } });
  if (!profile) throw new UploadError("Profil bulunamadı.");
  const existing = await prisma.profileMedia.findMany({ where: { profileId: profile.id }, select: { kind: true, fileName: true, rank: true } });
  const out: ImportResult = { added: 0, warnings: [], errors: [] };

  const metas: { meta: PickedMeta; kind: "photo" | "video" }[] = [];
  for (const id of input.driveFileIds) {
    try {
      const meta = await readPicked(id);
      const cls = classifyPicked(meta.mimeType, meta.size ? Number(meta.size) : undefined);
      if (cls.kind === "rejected") throw new UploadError(cls.reason ?? "Desteklenmeyen dosya.");
      if (cls.kind === "image") throw new UploadError(`"${meta.name}" WebP; sabit fotoğraf için JPEG/PNG seçin.`);
      if (await alreadyLinked(meta.id)) throw new UploadError(`"${meta.name}" zaten bir kayda bağlı.`);
      metas.push({ meta, kind: cls.kind === "video" ? "video" : "photo" });
    } catch (err) {
      out.errors.push(message(err, "Dosya okunamadı."));
    }
  }
  const limit = checkMediaLimits(
    { photos: existing.filter((e) => e.kind === "photo").length, hasVideo: existing.some((e) => e.kind === "video") },
    { photos: metas.filter((m) => m.kind === "photo").length, videos: metas.filter((m) => m.kind === "video").length },
  );
  if (limit) throw new UploadError(limit);

  const folderId = input.moveIntoFolder && metas.length > 0 ? await ensureMediaSubfolder(profile.id, "fixed") : null;
  const photoNames = existing.filter((e) => e.kind === "photo").map((e) => e.fileName);
  let photoRank = Math.max(0, ...existing.filter((e) => e.kind === "photo").map((e) => e.rank));
  for (const { meta, kind } of metas) {
    try {
      let durationSec: number | null = null;
      if (kind === "video") {
        const ms = Number(meta.videoMediaMetadata?.durationMillis);
        durationSec = Number.isFinite(ms) && ms > 0 ? ms / 1000 : null;
        const d = checkPickedVideoDuration(durationSec);
        if (d.error) throw new UploadError(`"${meta.name}": ${d.error}`);
        if (d.unknown) out.warnings.push(`"${meta.name}" süresi Drive'dan okunamadı; Etsy 5–15 sn şartını kendiniz doğrulayın.`);
      }
      let fileName: string;
      let rank: number;
      if (kind === "video") {
        fileName = videoFileName(meta.mimeType);
        rank = 1;
      } else {
        fileName = photoFileName(nextSeq(photoNames, (n) => photoFileName(n, meta.mimeType)), meta.mimeType);
        photoNames.push(fileName);
        rank = ++photoRank;
      }
      const w = kind === "video" ? meta.videoMediaMetadata?.width : meta.imageMediaMetadata?.width;
      const h = kind === "video" ? meta.videoMediaMetadata?.height : meta.imageMediaMetadata?.height;
      await prisma.profileMedia.create({
        data: {
          profileId: profile.id,
          kind,
          fileName,
          originalName: sanitizeName(meta.name, 255) || null,
          mimeType: meta.mimeType,
          sizeBytes: Number(meta.size ?? 0) || 1,
          width: w ?? null,
          height: h ?? null,
          durationSec,
          rank,
          driveFileId: meta.id,
          status: "uploaded",
        },
      });
      out.added++;
      await tidy(meta, fileName, folderId, out.warnings);
    } catch (err) {
      out.errors.push(message(err, "Dosya eklenemedi."));
    }
  }
  return out;
}
