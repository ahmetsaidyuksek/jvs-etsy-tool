import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { DriveError, downloadFile } from "@/lib/drive/client";
import { imageFile } from "@/lib/studio/service";

/** GET /api/studio/image/[id] — studyo gorselinin tam dosyasi (temizlik icin; yalnizca oturum acikken, yalnizca kayitli gorseller). */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await ctx.params;
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
  if (!id || id.length > 64) return fail("Geçersiz istek.", 400);
  const f = await imageFile(id);
  if (!f) return fail("Görsel bulunamadı.", 404);
  try {
    const { body, contentType } = await downloadFile(f.driveFileId, 40 * 1024 * 1024);
    return new NextResponse(new Uint8Array(body), { headers: { "Content-Type": f.mimeType || contentType, "Content-Length": String(body.length), "Cache-Control": "private, max-age=600" } });
  } catch (e) {
    if (e instanceof DriveError) return fail(e.message, e.status === 404 ? 404 : 502);
    return fail("Görsel alınamadı.", 500);
  }
}
