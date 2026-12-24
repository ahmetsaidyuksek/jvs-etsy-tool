import type { NextRequest } from "next/server";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { serveDriveThumbnail, thumbError, thumbSize } from "@/lib/drive/thumbnail-response";
import { getMediaDriveInfo } from "@/lib/profile-media/service";

/** GET /api/drive/thumbnail/media/[mediaId]?size=400 — profil sabit fotoğrafı veya boş mockup küçük resmi (boyut 100–1600). */
export async function GET(request: NextRequest, ctx: { params: Promise<{ mediaId: string }> }) {
  await requireOwnerWorkspaceSession();
  const { mediaId } = await ctx.params;
  if (!mediaId || mediaId.length > 64) return thumbError("Invalid request.", 400);
  const file = await getMediaDriveInfo(mediaId);
  if (!file) return thumbError("File not found.", 404);
  return serveDriveThumbnail(file.driveFileId, file.mimeType, thumbSize(request));
}
