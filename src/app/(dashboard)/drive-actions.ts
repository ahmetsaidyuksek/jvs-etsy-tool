"use server";

import { requireSession } from "@/lib/auth";
import { DriveError, getAccessTokenInfo } from "@/lib/drive";
import { PICKER_NOT_CONFIGURED_HINT } from "@/lib/drive/picker";
import { serverPickerConfig } from "@/lib/drive/picker-config";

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

/**
 * Google Picker'i acmak icin gerekenler: Picker API anahtari + proje numarasi (yalnizca sunucu ortam
 * degiskenleri, istemci paketine gomulmez) ve kisa omurlu Drive jetonu. Yalnizca oturum acmis kullaniciya
 * ve yalnizca Picker acilirken verilir. Anahtar Google'in tasarimi geregi tarayicida kullanilir; bu yuzden
 * Cloud Console'da HTTP referrer + yalnizca Picker API ile kisitlanmalidir.
 */
export async function getPickerSessionAction(): Promise<
  { ok: true; data: { token: string; apiKey: string; projectNumber: string } } | { ok: false; error: string }
> {
  await requireSession();
  const config = serverPickerConfig();
  if (!config) return { ok: false, error: PICKER_NOT_CONFIGURED_HINT };
  const tokenRes = await getDriveReadTokenAction();
  if (!tokenRes.ok) return tokenRes;
  return { ok: true, data: { token: tokenRes.data.token, ...config } };
}
