import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { DriveError, downloadFile, getFileThumbnail, isDriveConfigured } from "@/lib/drive/client";
import { getDesignDriveInfo } from "@/lib/repositories/designs";

const FALLBACK_MAX_BYTES = 5 * 1024 * 1024;
const CACHE = "private, max-age=3600";

function err(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

/** GET /api/drive/thumbnail/[designId]?size=400 — tasarımın Drive küçük resmi (yalnızca oturum açıkken). */
export async function GET(request: NextRequest, ctx: { params: Promise<{ designId: string }> }) {
  await requireSession();
  const { designId } = await ctx.params;
  if (!designId || designId.length > 64) return err("Geçersiz istek.", 400);
  const raw = Number(request.nextUrl.searchParams.get("size") ?? "400");
  const size = Number.isFinite(raw) ? Math.min(1600, Math.max(100, Math.round(raw))) : 400;

  try {
    const design = await getDesignDriveInfo(designId);
    if (!design) return err("Tasarım bulunamadı.", 404);
    if (!isDriveConfigured()) return err("Google Drive yapılandırılmamış.", 503);

    const thumb = await getFileThumbnail(design.driveFileId, size);
    if (thumb) {
      return new NextResponse(thumb.body, { headers: { "Content-Type": thumb.contentType, "Cache-Control": CACHE } });
    }
    if (design.mimeType.startsWith("image/")) {
      const file = await downloadFile(design.driveFileId, FALLBACK_MAX_BYTES);
      return new NextResponse(new Uint8Array(file.body), {
        headers: { "Content-Type": file.contentType, "Cache-Control": CACHE },
      });
    }
    return err("Küçük resim yok.", 404);
  } catch (e) {
    if (e instanceof DriveError) {
      return err(e.message, e.status === 404 ? 404 : e.status === 429 ? 429 : 502);
    }
    return err("Küçük resim alınamadı.", 500);
  }
}
