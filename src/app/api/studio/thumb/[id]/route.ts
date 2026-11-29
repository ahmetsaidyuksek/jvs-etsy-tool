import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { serveDriveThumbnail, thumbError, thumbSize } from "@/lib/drive/thumbnail-response";
import { imageFile } from "@/lib/studio/service";

/** GET /api/studio/thumb/[id]?size=400 — studyo gorselinin Drive kucuk resmi. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await ctx.params;
  if (!id || id.length > 64) return thumbError("Geçersiz istek.", 400);
  const f = await imageFile(id);
  if (!f) return thumbError("Görsel bulunamadı.", 404);
  return serveDriveThumbnail(f.driveFileId, f.mimeType, thumbSize(request));
}
