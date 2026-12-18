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
  if (!driveIdSchema.safeParse(driveFileId).success) throw new UploadError("Invalid Drive ID.");
  try {
    const f = (await getFile(driveFileId, FIELDS)) as unknown as PickedMeta;
    if (f.trashed) throw new UploadError(`"${f.name}" is in Drive trash.`);
    return f;
  } catch (err) {
    if (err instanceof DriveError && err.status === 404) throw new UploadError("Drive file missing or inaccessible.");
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
    warnings.push(`Could not rename "${meta.name}" in Drive: ${message(err, "error")}`);
  }
  if (folderId && !meta.parents?.includes(folderId)) {
    try {
      const old = meta.parents?.[0];
      if (!old) throw new UploadError("unknown current folder");
      await moveFile(meta.id, folderId, old);
    } catch (err) {
      warnings.push(`Could not move "${newName}" to folder: ${message(err, "error")}`);
    }
  }
}

export type ImportResult = { added: number; warnings: string[]; errors: string[] };

/** Picker ile secilen foto/videoyu profilin sabit medyasi olarak kaydeder (limitler: foto <= 19, tek video 5-15 sn). */
export async function importProfileMedia(input: { profileId: string; driveFileIds: string[]; moveIntoFolder: boolean }): Promise<ImportResult> {
  if (!(await getConnectionInfo())) throw new UploadError("Connect Google Drive in Settings.");
  const profile = await prisma.listingProfile.findUnique({ where: { id: input.profileId }, select: { id: true } });
  if (!profile) throw new UploadError("Profile not found.");
  const existing = await prisma.profileMedia.findMany({ where: { profileId: profile.id }, select: { kind: true, fileName: true, rank: true } });
  const out: ImportResult = { added: 0, warnings: [], errors: [] };

  const metas: { meta: PickedMeta; kind: "photo" | "video" }[] = [];
  for (const id of input.driveFileIds) {
    try {
      const meta = await readPicked(id);
      const cls = classifyPicked(meta.mimeType, meta.size ? Number(meta.size) : undefined);
      if (cls.kind === "rejected") throw new UploadError(cls.reason ?? "Unsupported file.");
      if (cls.kind === "image") throw new UploadError(`"${meta.name}" is WebP. Select a JPEG or PNG for fixed photos.`);
      if (await alreadyLinked(meta.id)) throw new UploadError(`"${meta.name}" is already linked to a record.`);
      metas.push({ meta, kind: cls.kind === "video" ? "video" : "photo" });
    } catch (err) {
      out.errors.push(message(err, "The file could not be read."));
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
        if (d.unknown) out.warnings.push(`Drive did not report the duration of "${meta.name}". Verify it is 5–15 seconds.`);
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
      out.errors.push(message(err, "Could not add file."));
    }
  }
  return out;
}
