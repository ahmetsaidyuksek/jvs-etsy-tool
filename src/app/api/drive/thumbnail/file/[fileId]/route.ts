import type { NextRequest } from "next/server";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { serveDriveThumbnail, thumbError, thumbSize } from "@/lib/drive/thumbnail-response";
import { getSkuFileDriveInfo } from "@/lib/repositories/skus";

/** GET /api/drive/thumbnail/file/[fileId]?size=400 — SKU dosyasının Drive küçük resmi (yalnızca oturum açıkken). */
export async function GET(request: NextRequest, ctx: { params: Promise<{ fileId: string }> }) {
  await requireOwnerWorkspaceSession();
  const { fileId } = await ctx.params;
  if (!fileId || fileId.length > 64) return thumbError("Invalid request.", 400);
  const file = await getSkuFileDriveInfo(fileId);
  if (!file || !file.driveFileId) return thumbError("File not found.", 404);
  return serveDriveThumbnail(file.driveFileId, file.mimeType, thumbSize(request));
}
