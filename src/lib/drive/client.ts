import "server-only";
import { JWT } from "google-auth-library";

const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const API = "https://www.googleapis.com/drive/v3";
export const FOLDER_MIME = "application/vnd.google-apps.folder";
export const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;

export class DriveError extends Error {
  constructor(
    message: string,
    public readonly status: number | null = null,
  ) {
    super(message);
    this.name = "DriveError";
  }
}

function privateKey(): string | null {
  const raw = process.env.GOOGLE_PRIVATE_KEY?.trim();
  if (!raw) return null;
  const unquoted = raw.replace(/^"([\s\S]*)"$/, "$1");
  return unquoted.replace(/\\n/g, "\n");
}

export function getServiceAccountEmail(): string | null {
  return process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || null;
}

export function isDriveConfigured(): boolean {
  return Boolean(getServiceAccountEmail() && privateKey());
}

const NOT_CONFIGURED =
  "Google Drive yapılandırılmamış. GOOGLE_SERVICE_ACCOUNT_EMAIL ve GOOGLE_PRIVATE_KEY ortam değişkenlerini ayarlayın.";

let client: { email: string; key: string; jwt: JWT } | null = null;
let cached: { token: string; expiresAt: number } | null = null;

/** Servis hesabi icin (onbellekli) erisim jetonu. */
export async function getAccessToken(): Promise<string> {
  const email = getServiceAccountEmail();
  const key = privateKey();
  if (!email || !key) throw new DriveError(NOT_CONFIGURED);
  if (cached && cached.expiresAt - 60_000 > Date.now()) return cached.token;
  if (!client || client.email !== email || client.key !== key) {
    client = { email, key, jwt: new JWT({ email, key, scopes: [SCOPE] }) };
    cached = null;
  }
  try {
    const creds = await client.jwt.authorize();
    if (!creds.access_token) throw new Error("jeton alınamadı");
    cached = { token: creds.access_token, expiresAt: creds.expiry_date ?? Date.now() + 50 * 60_000 };
    return cached.token;
  } catch (err) {
    client = null;
    cached = null;
    const detail = err instanceof Error ? err.message.slice(0, 160) : "";
    throw new DriveError(
      `Google Drive kimlik doğrulaması başarısız. Servis hesabı e-postasını ve özel anahtarı kontrol edin.${detail ? ` (${detail})` : ""}`,
    );
  }
}

function errorFor(status: number): DriveError {
  const email = getServiceAccountEmail() ?? "servis hesabı";
  if (status === 404) {
    return new DriveError(`Klasör veya dosya bulunamadı. Klasörü ${email} ile paylaştığınızdan emin olun.`, 404);
  }
  if (status === 403) {
    return new DriveError(
      `Erişim reddedildi. Klasörün ${email} ile paylaşıldığından ve Google Drive API'nin etkin olduğundan emin olun.`,
      403,
    );
  }
  if (status === 401) {
    return new DriveError("Google Drive kimlik doğrulaması reddedildi. Servis hesabı bilgilerini kontrol edin.", 401);
  }
  if (status === 429) return new DriveError("Google Drive istek sınırına ulaşıldı. Biraz sonra tekrar deneyin.", 429);
  return new DriveError(`Google Drive hatası (${status}).`, status);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Query = Record<string, string | number | boolean | undefined>;

/** Drive v3 GET istegi (429/5xx'te en fazla 3 yeniden deneme). Basarisiz yanitta DriveError firlatir. */
export async function driveFetch(path: string, query: Query = {}): Promise<Response> {
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, String(v));
  const maxRetries = 3;
  let refreshed = false;
  for (let attempt = 0; ; attempt++) {
    const token = await getAccessToken();
    let res: Response;
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    } catch {
      if (attempt < maxRetries) {
        await sleep(400 * 2 ** attempt);
        continue;
      }
      throw new DriveError("Google Drive'e ulaşılamadı. İnternet bağlantınızı kontrol edin.");
    }
    if (res.ok) return res;
    await res.body?.cancel().catch(() => undefined);
    if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
      await sleep(400 * 2 ** attempt);
      continue;
    }
    if (res.status === 401 && !refreshed) {
      refreshed = true;
      cached = null; // jeton gecersiz olmus olabilir; bir kez yenile
      continue;
    }
    throw errorFor(res.status);
  }
}

async function driveJson<T>(path: string, query: Query): Promise<T> {
  return (await driveFetch(path, query)).json() as Promise<T>;
}

const LIST_FLAGS = { supportsAllDrives: true, includeItemsFromAllDrives: true } as const;

export type DriveFolder = { id: string; name: string };
export type DriveImage = { id: string; name: string; mimeType: string; modifiedTime: string | null };

function esc(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export async function getFolder(id: string): Promise<DriveFolder> {
  const f = await driveJson<{ id: string; name: string; mimeType: string }>(`/files/${encodeURIComponent(id)}`, {
    fields: "id,name,mimeType",
    supportsAllDrives: true,
  });
  if (f.mimeType !== FOLDER_MIME) throw new DriveError("Bu bağlantı bir klasöre ait değil. Bir klasör bağlantısı girin.");
  return { id: f.id, name: f.name };
}

type ListResponse<T> = { files?: T[]; nextPageToken?: string };

async function listAll<T>(query: string, fields: string, pageSize: number): Promise<T[]> {
  const out: T[] = [];
  let pageToken: string | undefined;
  do {
    const page = await driveJson<ListResponse<T>>("/files", {
      q: query,
      fields: `nextPageToken,files(${fields})`,
      pageSize,
      pageToken,
      orderBy: "name",
      ...LIST_FLAGS,
    });
    out.push(...(page.files ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out;
}

export async function listSubfolders(parentId: string): Promise<DriveFolder[]> {
  return listAll<DriveFolder>(
    `mimeType='${FOLDER_MIME}' and trashed=false and '${esc(parentId)}' in parents`,
    "id,name",
    1000,
  );
}

export async function listImages(parentId: string): Promise<DriveImage[]> {
  const files = await listAll<{ id: string; name: string; mimeType: string; modifiedTime?: string }>(
    `mimeType contains 'image/' and trashed=false and '${esc(parentId)}' in parents`,
    "id,name,mimeType,modifiedTime",
    200,
  );
  return files.map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, modifiedTime: f.modifiedTime ?? null }));
}

/** Dosyanin Google tarafindan uretilen kucuk resmi (yoksa null). Boyut son ekini istenen boyuta cevirir. */
export async function getFileThumbnail(
  fileId: string,
  size: number,
): Promise<{ body: ArrayBuffer; contentType: string } | null> {
  const meta = await driveJson<{ thumbnailLink?: string }>(`/files/${encodeURIComponent(fileId)}`, {
    fields: "thumbnailLink",
    supportsAllDrives: true,
  });
  const link = meta.thumbnailLink;
  if (!link) return null;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  // Yalnizca Google'in kendi resim sunucularina istek yapilir.
  if (url.protocol !== "https:" || !/(^|\.)(googleusercontent|ggpht)\.com$/.test(url.hostname)) return null;
  const px = Math.min(1600, Math.max(100, Math.round(size)));
  const sized = /=s\d+/.test(link) ? link.replace(/=s\d+/, `=s${px}`) : `${link}=s${px}`;
  const token = await getAccessToken();
  const res = await fetch(sized, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    return null;
  }
  return { body: await res.arrayBuffer(), contentType: res.headers.get("content-type") ?? "image/png" };
}

/** Dosya icerigini indirir (alt=media). maxBytes (en fazla 25 MB) asilirsa hata verir. */
export async function downloadFile(
  fileId: string,
  maxBytes: number = MAX_DOWNLOAD_BYTES,
): Promise<{ body: Buffer; contentType: string }> {
  const limit = Math.min(maxBytes, MAX_DOWNLOAD_BYTES);
  const tooBig = () => new DriveError(`Dosya çok büyük (en fazla ${Math.round((limit / 1024 / 1024) * 10) / 10} MB).`);
  const res = await driveFetch(`/files/${encodeURIComponent(fileId)}`, { alt: "media", supportsAllDrives: true });
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) {
    await res.body?.cancel().catch(() => undefined);
    throw tooBig();
  }
  const reader = res.body?.getReader();
  if (!reader) throw new DriveError("Dosya indirilemedi.");
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      throw tooBig();
    }
    chunks.push(value);
  }
  return { body: Buffer.concat(chunks), contentType: res.headers.get("content-type") ?? "application/octet-stream" };
}
