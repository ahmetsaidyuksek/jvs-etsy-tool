import { NextResponse, type NextRequest } from "next/server";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { DriveError, downloadFile } from "@/lib/drive/client";
import { getSkuFileDriveInfo } from "@/lib/repositories/skus";

const MAX_BYTES = 60 * 1024 * 1024;

/**
 * GET /api/drive/file/[fileId] — SKU tasarim dosyasinin (SkuFile.id) icerigi; baski ZIP'i icin (yalnizca oturum acikken).
 * Yalnizca veritabanindaki SkuFile kayitlari: keyfi Drive kimligi KABUL EDILMEZ. Hicbir sey yazilmaz/silinmez.
 */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ fileId: string }> }) {
  await requireOwnerWorkspaceSession();
  const { fileId } = await ctx.params;
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
  if (!fileId || fileId.length > 64) return fail("Invalid request.", 400);
  const file = await getSkuFileDriveInfo(fileId);
  if (!file || !file.driveFileId || file.status !== "uploaded") return fail("File not found.", 404);
  try {
    const { body, contentType } = await downloadFile(file.driveFileId, MAX_BYTES);
    return new NextResponse(new Uint8Array(body), {
      headers: { "Content-Type": file.mimeType || contentType, "Content-Length": String(body.length), "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof DriveError) return fail(e.message, e.status === null ? 503 : e.status === 404 ? 404 : e.status === 429 ? 429 : 502);
    return fail("Could not retrieve the file.", 500);
  }
}
