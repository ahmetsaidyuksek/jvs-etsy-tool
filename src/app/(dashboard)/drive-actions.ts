"use server";

import { requireSession } from "@/lib/auth";
import { DriveError, getAccessTokenInfo } from "@/lib/drive";

/**
 * Tarayicinin Drive'dan dosya okumasi ve Google Picker'i acmasi icin kisa omurlu erisim jetonu
 * (yalnizca drive.file kapsami). Dosya baytlari sunucudan gecmez. Jeton asla loglanmaz.
 */
export async function getDriveReadTokenAction(): Promise<
  { ok: true; data: { token: string; expiresAt: number } } | { ok: false; error: string }
> {
  await requireSession();
  try {
    const { token, expiresAt } = await getAccessTokenInfo();
    return { ok: true, data: { token, expiresAt: expiresAt.getTime() } };
  } catch (err) {
    if (err instanceof DriveError) return { ok: false, error: err.message.slice(0, 300) };
    return { ok: false, error: "Google Drive erişim jetonu alınamadı." };
  }
}
