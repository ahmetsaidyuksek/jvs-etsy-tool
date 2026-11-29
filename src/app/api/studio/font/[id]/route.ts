import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { DriveError, downloadFile } from "@/lib/drive/client";
import { fontFile } from "@/lib/studio/templates";

/** GET /api/studio/font/[id] — kullanicinin yukledigi font dosyasi (duzenleyici FontFace ile yukler). */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await ctx.params;
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!id || id.length > 64) return fail("Geçersiz istek.", 400);
  const f = await fontFile(id);
  if (!f) return fail("Font bulunamadı.", 404);
  try {
    const { body } = await downloadFile(f.driveFileId, 4 * 1024 * 1024);
    return new NextResponse(new Uint8Array(body), { headers: { "Content-Type": f.mimeType, "Cache-Control": "private, max-age=86400" } });
  } catch (e) {
    return fail(e instanceof DriveError ? e.message : "Font alınamadı.", 502);
  }
}
