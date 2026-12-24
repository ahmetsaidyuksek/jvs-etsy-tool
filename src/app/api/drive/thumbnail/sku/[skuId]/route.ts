import type { NextRequest } from "next/server";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { serveDriveThumbnail, thumbError, thumbSize } from "@/lib/drive/thumbnail-response";
import { getSkuThumbnailFile } from "@/lib/repositories/skus";

/** GET /api/drive/thumbnail/sku/[skuId]?size=400 — SKU'nun ön dosyası (yoksa ilk yüklenmiş dosyası) küçük resmi. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ skuId: string }> }) {
  await requireOwnerWorkspaceSession();
  const { skuId } = await ctx.params;
  if (!skuId || skuId.length > 64) return thumbError("Invalid request.", 400);
  const file = await getSkuThumbnailFile(skuId);
  if (!file?.driveFileId) return thumbError("No file has been uploaded for this SKU.", 404);
  return serveDriveThumbnail(file.driveFileId, file.mimeType, thumbSize(request));
}
