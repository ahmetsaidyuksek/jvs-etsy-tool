"use server";

import { requireOwnerWorkspaceSession } from "@/lib/auth";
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
  await requireOwnerWorkspaceSession();
  try {
    const { token, expiresAt } = await getAccessTokenInfo();
    return { ok: true, data: { token, expiresAt: expiresAt.getTime() } };
  } catch (err) {
    if (err instanceof DriveError) return { ok: false, error: err.message.slice(0, 300) };
    return { ok: false, error: "Could not get a Google Drive access token." };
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
  await requireOwnerWorkspaceSession();
  const config = serverPickerConfig();
  if (!config) return { ok: false, error: PICKER_NOT_CONFIGURED_HINT };
  const tokenRes = await getDriveReadTokenAction();
  if (!tokenRes.ok) return tokenRes;
  return { ok: true, data: { token: tokenRes.data.token, ...config } };
}

/** Uygulama ici Drive gezgini: klasor icerigi / arama (drive.file kapsaminda gorunen dosyalar). */
export async function browseDriveAction(input: { folderId?: string | null; query?: string; mode: "folder" | "files"; mimeTypes?: string[]; scope?: "my" | "shared" | "app" }): Promise<{ ok: true; data: import("@/lib/drive/browse").BrowseResult } | { ok: false; error: string }> {
  await requireOwnerWorkspaceSession();
  if (input.folderId && !/^[A-Za-z0-9_-]{4,200}$/.test(input.folderId)) return { ok: false, error: "Invalid folder." };
  try {
    const { browseDrive } = await import("@/lib/drive/browse");
    return { ok: true, data: await browseDrive({ folderId: input.folderId, query: input.query, mode: input.mode === "folder" ? "folder" : "files", mimeTypes: input.mimeTypes?.slice(0, 20), scope: input.scope === "shared" || input.scope === "app" ? input.scope : "my" }) };
  } catch (err) {
    if (err instanceof DriveError) return { ok: false, error: err.message.slice(0, 300) };
    return { ok: false, error: "Could not read the Drive folder." };
  }
}
