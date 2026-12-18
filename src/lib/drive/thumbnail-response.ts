import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { DriveError, downloadFile, getFileThumbnail } from "./client";

const FALLBACK_MAX_BYTES = 5 * 1024 * 1024;
// Ayni kimlik ayni dosyayi gosterir (dosya degisirse kimlik de degisir): tarayici 7 gun tutar, sonra arka planda yeniler.
const CACHE = "private, max-age=604800, stale-while-revalidate=86400";

export function thumbError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export function thumbSize(request: NextRequest): number {
  const raw = Number(request.nextUrl.searchParams.get("size") ?? "400");
  return Number.isFinite(raw) ? Math.min(1600, Math.max(100, Math.round(raw))) : 400;
}

/** Drive dosyasinin kucuk resmini (yoksa kucuk bir gorselin kendisini) yanit olarak dondurur. */
export async function serveDriveThumbnail(driveFileId: string, mimeType: string, size: number) {
  try {
    const thumb = await getFileThumbnail(driveFileId, size);
    if (thumb) {
      return new NextResponse(thumb.body, { headers: { "Content-Type": thumb.contentType, "Cache-Control": CACHE } });
    }
    if (mimeType.startsWith("image/")) {
      const file = await downloadFile(driveFileId, FALLBACK_MAX_BYTES);
      return new NextResponse(new Uint8Array(file.body), {
        headers: { "Content-Type": file.contentType, "Cache-Control": CACHE },
      });
    }
    return thumbError("No thumbnail.", 404);
  } catch (e) {
    if (e instanceof DriveError) {
      // Bagli degil / yapilandirilmamis: 503; bulunamadi: 404
      if (e.status === null) return thumbError(e.message, 503);
      return thumbError(e.message, e.status === 404 ? 404 : e.status === 429 ? 429 : 502);
    }
    return thumbError("Could not load thumbnail.", 500);
  }
}
