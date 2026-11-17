import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { serveDriveThumbnail, thumbError, thumbSize } from "@/lib/drive/thumbnail-response";
import { getListingImageDriveFileId } from "@/lib/repositories/listings";

/** GET /api/drive/thumbnail/listing-image/[imageId]?size=400 — Drive'a bağlı ilan görselinin (mockup/sabit fotoğraf) küçük resmi. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ imageId: string }> }) {
  await requireSession();
  const { imageId } = await ctx.params;
  if (!imageId || imageId.length > 64) return thumbError("Geçersiz istek.", 400);
  const driveFileId = await getListingImageDriveFileId(imageId);
  if (!driveFileId) return thumbError("Dosya bulunamadı.", 404);
  return serveDriveThumbnail(driveFileId, "image/jpeg", thumbSize(request));
}
