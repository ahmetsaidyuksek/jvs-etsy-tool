import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { serveDriveThumbnail, thumbError, thumbSize } from "@/lib/drive/thumbnail-response";

/**
 * GET /api/drive/thumbnail/drive/[driveFileId]?size=200 — Drive gezgini onizlemesi (yalnizca oturum acikken).
 * drive.file kapsami geregi yalnizca uygulamanin erisebildigi dosyalarin kucuk resmi gelir.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ driveFileId: string }> }) {
  await requireSession();
  const { driveFileId } = await ctx.params;
  if (!driveFileId || !/^[A-Za-z0-9_-]{10,200}$/.test(driveFileId)) return thumbError("Invalid request.", 400);
  return serveDriveThumbnail(driveFileId, "image/*", thumbSize(request));
}
