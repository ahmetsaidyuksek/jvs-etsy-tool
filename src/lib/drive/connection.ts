import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { prisma } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { DriveError, INVALID_GRANT, NOT_CONFIGURED, NOT_CONNECTED } from "./errors";
import { OAuthError, getGoogleConfig, refreshAccessToken, revokeToken } from "./oauth";

const ID = "default";
const SKEW_MS = 60_000;

export type GoogleConnectionInfo = {
  email: string | null;
  scopes: string;
  rootFolderId: string | null;
  rootFolderName: string | null;
};

// A delegate has no owner session, even when their own workspace has Drive.
export async function requireDriveOwner() {
  const scope = await getBusinessScope();
  if (scope.delegated || !scope.session || scope.session.role !== "owner" ||
      scope.session.workspaceId !== scope.workspaceId || scope.session.accountId !== scope.accountId) {
    throw new DriveError("Workspace owner required.", 403);
  }
}

// Used for folder routing on the server. Members must never receive the
// connection details or an access token via a client component or action.
export async function storageRoot() {
  const { delegated } = await getBusinessScope();
  if (delegated) await delegated.recheck();
  return prisma.googleConnection.findUnique({
    where: { id: ID },
    select: { rootFolderId: true, rootFolderName: true },
  });
}

export async function driveLinked(): Promise<boolean> {
  return !!(await prisma.googleConnection.findUnique({ where: { id: ID }, select: { id: true } }));
}

export async function getConnectionInfo(): Promise<GoogleConnectionInfo | null> {
  if ((await getBusinessScope()).delegated) throw new DriveError("Workspace owner required.", 403);
  return prisma.googleConnection.findUnique({
    where: { id: ID },
    select: { email: true, scopes: true, rootFolderId: true, rootFolderName: true },
  });
}

export async function saveGoogleConnection(args: {
  email: string | null;
  accessToken: string;
  refreshToken: string;
  expiresInSec: number;
  scopes: string;
}): Promise<void> {
  await requireDriveOwner();
  const data = {
    email: args.email,
    accessToken: encrypt(args.accessToken),
    refreshToken: encrypt(args.refreshToken),
    expiresAt: new Date(Date.now() + args.expiresInSec * 1000),
    scopes: args.scopes,
  };
  await prisma.googleConnection.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
}

export async function setRootFolder(id: string, name: string): Promise<void> {
  await requireDriveOwner();
  await prisma.googleConnection.update({ where: { id: ID }, data: { rootFolderId: id, rootFolderName: name } });
}

/** Önce (en iyi çaba) Google tarafında yetkiyi iptal eder, sonra satırı siler. Drive'daki dosyalar kalır. */
export async function disconnectGoogle(): Promise<void> {
  await requireDriveOwner();
  const row = await prisma.googleConnection.findUnique({ where: { id: ID } });
  if (row) {
    try {
      await revokeToken(decrypt(row.refreshToken));
    } catch {
      // Şifre çözülemese de bağlantı silinir.
    }
  }
  await prisma.googleConnection.deleteMany({ where: { id: ID } });
}

const inflight = new Map<string, Promise<string>>();

async function loadAndRefresh(force: boolean): Promise<string> {
  const row = await prisma.googleConnection.findUnique({ where: { id: ID } });
  if (!row) throw new DriveError(NOT_CONNECTED);
  if (!force && row.expiresAt.getTime() - SKEW_MS > Date.now()) return decrypt(row.accessToken);

  const config = getGoogleConfig();
  if (!config) throw new DriveError(NOT_CONFIGURED);
  try {
    const t = await refreshAccessToken(config, decrypt(row.refreshToken));
    if (!t.access_token) throw new OAuthError("no_access_token", 0);
    await prisma.googleConnection.update({
      where: { id: ID, refreshToken: row.refreshToken },
      data: {
        accessToken: encrypt(t.access_token),
        expiresAt: new Date(Date.now() + (t.expires_in ?? 3600) * 1000),
        ...(t.refresh_token ? { refreshToken: encrypt(t.refresh_token) } : {}),
      },
    });
    return t.access_token;
  } catch (err) {
    if (err instanceof OAuthError && err.code === "invalid_grant") {
      await prisma.googleConnection.deleteMany({ where: { id: ID, refreshToken: row.refreshToken } });
      throw new DriveError(INVALID_GRANT, 401);
    }
    if (err instanceof DriveError) throw err;
    throw new DriveError("Google jetonu yenilenemedi. Biraz sonra tekrar deneyin.", 502);
  }
}

/** Geçerli erişim jetonu; 60 sn'den az kaldıysa yeniler. Eş zamanlı istekler tek yenilemeyi paylaşır. */
export async function getAccessToken(force = false): Promise<string> {
  await requireDriveOwner();
  return getRequestToken(force);
}

export async function getRequestToken(force = false): Promise<string> {
  const { workspaceId, delegated, shopRecordId, activeIds } = await getBusinessScope();
  if (delegated) {
    if (!shopRecordId || activeIds.length !== 1 || activeIds[0] !== shopRecordId ||
        !["designs.upload", "designs.download", "mockups.download", "profiles.generate",
          "resources.copy", "listings.push", "settings.view"].includes(delegated.permission)) {
      throw new DriveError("Shop file access denied.", 403);
    }
    await delegated.recheck();
  }
  // Every caller checks its own assignment even when a refresh is shared.
  let pending = inflight.get(workspaceId);
  if (!pending) {
    pending = loadAndRefresh(force).finally(() => { inflight.delete(workspaceId); });
    inflight.set(workspaceId, pending);
  }
  const token = await pending;
  if (delegated) await delegated.recheck();
  return token;
}

/**
 * Tarayıcının Drive'dan dosya okuması için kısa ömürlü erişim jetonu ve bitiş zamanı.
 * Kalan süre `minRemainingMs`'den azsa önce yenilenir. Jeton yalnızca drive.file kapsamlıdır.
 */
export async function getAccessTokenInfo(minRemainingMs = 5 * 60_000): Promise<{ token: string; expiresAt: Date }> {
  await requireDriveOwner();
  let token = await getAccessToken();
  let row = await prisma.googleConnection.findUnique({ where: { id: ID }, select: { expiresAt: true } });
  if (!row) throw new DriveError(NOT_CONNECTED);
  if (row.expiresAt.getTime() - Date.now() < minRemainingMs) {
    token = await getAccessToken(true);
    row = await prisma.googleConnection.findUnique({ where: { id: ID }, select: { expiresAt: true } });
    if (!row) throw new DriveError(NOT_CONNECTED);
  }
  return { token, expiresAt: row.expiresAt };
}
