import { getBusinessScope } from "@/lib/business-scope";
import { decrypt } from "@/lib/crypto";
import type { NextRequest } from "next/server";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { serveDriveThumbnail, thumbError, thumbSize } from "@/lib/drive/thumbnail-response";

/**
 * GET /api/drive/thumbnail/drive/[driveFileId]?size=200 — Drive gezgini onizlemesi (yalnizca oturum acikken).
 * drive.file kapsami geregi yalnizca uygulamanin erisebildigi dosyalarin kucuk resmi gelir.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ driveFileId: string }> }) {
  await requireOwnerWorkspaceSession();
  const { driveFileId } = await ctx.params;
  if (!driveFileId || !/^[A-Za-z0-9_-]{10,200}$/.test(driveFileId)) return thumbError("Invalid request.", 400);
  const { workspaceId, accountId } = await getBusinessScope();
  try {
    const [purpose, workspace, account, file, expires] = JSON.parse(decrypt(request.nextUrl.searchParams.get("grant") ?? ""));
    if (purpose !== "drive-thumbnail" || workspace !== workspaceId || account !== accountId ||
        file !== driveFileId || typeof expires !== "number" || expires <= Date.now()) {
      return thumbError("Preview expired.", 403);
    }
  } catch {
    return thumbError("Invalid preview.", 403);
  }
  return serveDriveThumbnail(driveFileId, "image/*", thumbSize(request));
}
