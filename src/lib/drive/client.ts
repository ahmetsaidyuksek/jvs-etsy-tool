import "server-only";
import { getAccessToken, getConnectionInfo, setRootFolder } from "./connection";
import { DriveError, NOT_CONNECTED } from "./errors";
import { getGoogleConfig } from "./oauth";

export { DriveError } from "./errors";

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3/files";
export const FOLDER_MIME = "application/vnd.google-apps.folder";
export const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;
/** Etsy gonderimi: gorsel en fazla 20 MB, video en fazla 100 MB (indirme ust siniri 100 MB). */
export const MAX_IMAGE_DOWNLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_DOWNLOAD_BYTES = 100 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const UPLOAD_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const ROOT_FOLDER_NAME = "JVS - Listing Tool";

/** OAuth istemci bilgileri (ortam değişkenleri) tanımlı mı? */
export function isDriveConfigured(): boolean {
  return getGoogleConfig() !== null;
}

function errorFor(status: number): DriveError {
  if (status === 404) {
    return new DriveError(
      "Klasör veya dosya bulunamadı. Uygulama yalnızca kendi oluşturduğu dosyalara erişebilir.",
      404,
    );
  }
  if (status === 403) {
    return new DriveError(
      "Erişim reddedildi. Google Drive API'nin etkin olduğundan ve bağlantı izinlerinin verildiğinden emin olun.",
      403,
    );
  }
  if (status === 401) {
    return new DriveError("Google Drive kimlik doğrulaması reddedildi. Yeniden bağlanmayı deneyin.", 401);
  }
  if (status === 429) return new DriveError("Google Drive istek sınırına ulaşıldı. Biraz sonra tekrar deneyin.", 429);
  return new DriveError(`Google Drive hatası (${status}).`, status);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Query = Record<string, string | number | boolean | undefined>;

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH";
  query?: Query;
  /** JSON gövde (varsa Content-Type eklenir). */
  json?: unknown;
  headers?: Record<string, string>;
};

/**
 * Kimlik doğrulamalı Drive isteği. Başarısız yanıtta DriveError fırlatır.
 * Yalnızca GET, 429/5xx'te en fazla 3 kez yeniden denenir (yazma istekleri tekrarlanmaz).
 * 401'de jeton bir kez zorla yenilenip istek tekrarlanır.
 */
async function request(url: URL, opts: RequestOptions = {}): Promise<Response> {
  const method = opts.method ?? "GET";
  const maxRetries = method === "GET" ? 3 : 0;
  let refreshed = false;
  for (let attempt = 0; ; attempt++) {
    const token = await getAccessToken(refreshed);
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, ...opts.headers };
    if (opts.json !== undefined) headers["Content-Type"] = "application/json; charset=UTF-8";
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined,
        cache: "no-store",
      });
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
      refreshed = true; // jeton geçersiz olmuş olabilir; bir kez yenile
      continue;
    }
    throw errorFor(res.status);
  }
}

function apiUrl(path: string, query: Query = {}): URL {
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, String(v));
  return url;
}

/** Drive v3 GET isteği (429/5xx'te en fazla 3 yeniden deneme). Başarısız yanıtta DriveError fırlatır. */
export function driveFetch(path: string, query: Query = {}): Promise<Response> {
  return request(apiUrl(path, query));
}

export async function driveJson<T>(path: string, query: Query = {}, opts: Omit<RequestOptions, "query"> = {}): Promise<T> {
  return (await request(apiUrl(path, query), opts)).json() as Promise<T>;
}

const LIST_FLAGS = { supportsAllDrives: true, includeItemsFromAllDrives: true } as const;

export type DriveFile = {
  id: string;
  name: string;
  mimeType?: string;
  size?: string;
  trashed?: boolean;
  webViewLink?: string;
  thumbnailLink?: string;
  modifiedTime?: string;
  parents?: string[];
};

function esc(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

const DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;
function assertId(id: string): string {
  if (!DRIVE_ID_RE.test(id)) throw new DriveError("Geçersiz Drive kimliği.", 400);
  return id;
}

// --- Okuma ------------------------------------------------------------------------

export async function getFile(id: string, fields = "id,name,mimeType,trashed,webViewLink"): Promise<DriveFile> {
  return driveJson<DriveFile>(`/files/${encodeURIComponent(assertId(id))}`, { fields, supportsAllDrives: true });
}

export async function listChildren(
  parentId: string,
  opts: { foldersOnly?: boolean; fields?: string } = {},
): Promise<DriveFile[]> {
  const q = [`'${esc(assertId(parentId))}' in parents`, "trashed=false"];
  if (opts.foldersOnly) q.push(`mimeType='${FOLDER_MIME}'`);
  const out: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const page = await driveJson<{ files?: DriveFile[]; nextPageToken?: string }>("/files", {
      q: q.join(" and "),
      fields: `nextPageToken,files(${opts.fields ?? "id,name,mimeType,size,modifiedTime"})`,
      pageSize: 200,
      pageToken,
      orderBy: "name",
      ...LIST_FLAGS,
    });
    out.push(...(page.files ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out;
}

// Kucuk resim adresi (thumbnailLink) birkac saat gecerlidir: sunucu ornegi basina 30 dk tutulur, her gorselde bir Drive
// cagrisi az yapilir. Adres reddedilirse (suresi dolmus) bir kez tazelenir.
const THUMB_LINK_TTL_MS = 30 * 60 * 1000;
const thumbLinks = new Map<string, { link: string | null; at: number }>();

async function thumbnailLinkOf(fileId: string, fresh: boolean): Promise<string | null> {
  const hit = thumbLinks.get(fileId);
  if (!fresh && hit && Date.now() - hit.at < THUMB_LINK_TTL_MS) return hit.link;
  const meta = await driveJson<{ thumbnailLink?: string }>(`/files/${encodeURIComponent(assertId(fileId))}`, {
    fields: "thumbnailLink",
    supportsAllDrives: true,
  });
  const link = meta.thumbnailLink ?? null;
  if (thumbLinks.size > 2000) thumbLinks.clear();
  thumbLinks.set(fileId, { link, at: Date.now() });
  return link;
}

/** Dosyanın Google tarafından üretilen küçük resmi (yoksa null). Boyut son ekini istenen boyuta çevirir. */
export async function getFileThumbnail(fileId: string, size: number, fresh = false): Promise<{ body: ArrayBuffer; contentType: string } | null> {
  const link = await thumbnailLinkOf(fileId, fresh);
  if (!link) return null;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  // Yalnızca Google'ın kendi resim sunucularına istek yapılır.
  if (url.protocol !== "https:" || !/(^|\.)(googleusercontent|ggpht)\.com$/.test(url.hostname)) return null;
  const px = Math.min(1600, Math.max(100, Math.round(size)));
  const sized = /=s\d+/.test(link) ? link.replace(/=s\d+/, `=s${px}`) : `${link}=s${px}`;
  const token = await getAccessToken();
  const res = await fetch(sized, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    // Onbellekteki adresin suresi dolmus olabilir: bir kez taze adresle dene
    return fresh ? null : getFileThumbnail(fileId, size, true);
  }
  return { body: await res.arrayBuffer(), contentType: res.headers.get("content-type") ?? "image/png" };
}

/** Dosya içeriğini indirir (alt=media). maxBytes (en fazla 100 MB; varsayılan 25 MB) aşılırsa hata verir. */
export async function downloadFile(
  fileId: string,
  maxBytes: number = MAX_DOWNLOAD_BYTES,
): Promise<{ body: Buffer; contentType: string }> {
  const limit = Math.min(maxBytes, MAX_VIDEO_DOWNLOAD_BYTES);
  const tooBig = () => new DriveError(`Dosya çok büyük (en fazla ${Math.round((limit / 1024 / 1024) * 10) / 10} MB).`);
  const res = await driveFetch(`/files/${encodeURIComponent(assertId(fileId))}`, { alt: "media", supportsAllDrives: true });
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

// --- Yazma (drive.file kapsamı: yalnızca uygulamanın oluşturduğu dosya/klasörler) --------

export async function createFolder(name: string, parentId?: string): Promise<DriveFile> {
  const clean = name.trim();
  if (!clean || clean.length > 255) throw new DriveError("Klasör adı 1-255 karakter olmalı.", 400);
  return driveJson<DriveFile>(
    "/files",
    { fields: "id,name,webViewLink", supportsAllDrives: true },
    {
      method: "POST",
      json: { name: clean, mimeType: FOLDER_MIME, ...(parentId ? { parents: [assertId(parentId)] } : {}) },
    },
  );
}

export async function renameFile(id: string, name: string): Promise<DriveFile> {
  const clean = name.trim();
  if (!clean || clean.length > 255) throw new DriveError("Ad 1-255 karakter olmalı.", 400);
  return driveJson<DriveFile>(
    `/files/${encodeURIComponent(assertId(id))}`,
    { fields: "id,name", supportsAllDrives: true },
    { method: "PATCH", json: { name: clean } },
  );
}

/** Dosya/klasörü bir üst klasörden diğerine taşır (addParents/removeParents). Silme yok; drive.file: yalnızca uygulamanın oluşturdukları. */
export async function moveFile(id: string, newParentId: string, oldParentId: string): Promise<void> {
  await driveJson(
    `/files/${encodeURIComponent(assertId(id))}`,
    {
      addParents: assertId(newParentId),
      removeParents: assertId(oldParentId),
      fields: "id,parents",
      supportsAllDrives: true,
    },
    { method: "PATCH", json: {} },
  );
}

/**
 * Dosyayı Drive'ın kendi `files.copy` ucuyla kopyalar (baytlar sunucudan geçmez): yeni ad ve üst klasör.
 * Yalnızca uygulamanın erişebildiği (drive.file) dosyalar kopyalanır. Yazma isteği: yeniden denenmez.
 */
export async function copyFile(id: string, name: string, parentId: string): Promise<DriveFile> {
  const clean = name.trim();
  if (!clean || clean.length > 255) throw new DriveError("Ad 1-255 karakter olmalı.", 400);
  return driveJson<DriveFile>(
    `/files/${encodeURIComponent(assertId(id))}/copy`,
    { fields: "id,name,mimeType,size,parents", supportsAllDrives: true },
    { method: "POST", json: { name: clean, parents: [assertId(parentId)] } },
  );
}

/** Dosya/klasörü çöpe taşır (kalıcı silme yok; Drive çöpünden geri alınabilir). */
export async function trashFile(id: string): Promise<void> {
  await driveJson(
    `/files/${encodeURIComponent(assertId(id))}`,
    { fields: "id,trashed", supportsAllDrives: true },
    { method: "PATCH", json: { trashed: true } },
  );
}

/** Çöpe taşınmış dosya/klasörü geri alır (Silinenler'den geri yükleme). Çöpte değilse zararsızdır. */
export async function untrashFile(id: string): Promise<void> {
  await driveJson(
    `/files/${encodeURIComponent(assertId(id))}`,
    { fields: "id,trashed", supportsAllDrives: true },
    { method: "PATCH", json: { trashed: false } },
  );
}

/** Üst klasörün altında adı eşleşen (çöpte olmayan) klasör; drive.file nedeniyle yalnızca uygulamanın oluşturdukları bulunur. */
export async function findChildFolderByName(parentId: string, name: string): Promise<DriveFile | null> {
  const res = await driveJson<{ files?: DriveFile[] }>("/files", {
    q: `mimeType='${FOLDER_MIME}' and trashed=false and name='${esc(name.trim())}' and '${esc(assertId(parentId))}' in parents`,
    fields: "files(id,name,webViewLink)",
    pageSize: 1,
    ...LIST_FLAGS,
  });
  return res.files?.[0] ?? null;
}

/** Üst klasör altında klasörü bulur, yoksa oluşturur. */
export async function ensureFolderPath(parentId: string, name: string): Promise<DriveFile> {
  return (await findChildFolderByName(parentId, name)) ?? (await createFolder(name, parentId));
}

/**
 * Kayıtlı kök klasörü döndürür (çöpte değilse). Yoksa/çöpteyse Drive'ın kökünde
 * "JVS - Listing Tool" klasörünü oluşturup kimliğini bağlantı kaydına yazar.
 */
export async function ensureRootFolder(): Promise<{ id: string; name: string; created: boolean }> {
  const info = await getConnectionInfo();
  if (!info) throw new DriveError(NOT_CONNECTED);
  if (info.rootFolderId) {
    try {
      const f = await getFile(info.rootFolderId, "id,name,trashed");
      if (!f.trashed) {
        if (f.name !== info.rootFolderName) await setRootFolder(f.id, f.name);
        return { id: f.id, name: f.name, created: false };
      }
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) throw err;
    }
  }
  const folder = await createFolder(ROOT_FOLDER_NAME);
  await setRootFolder(folder.id, folder.name);
  return { id: folder.id, name: folder.name, created: true };
}

/**
 * Tarayıcıdan doğrudan Drive'a yükleme (resumable upload) akışı:
 *  1. Sunucu (burası), kullanıcının jetonuyla bir yükleme oturumu açar ve Google'ın verdiği
 *     `Location` adresini (uploadUrl) tarayıcıya döndürür.
 *  2. Tarayıcı dosya baytlarını doğrudan bu adrese PUT eder. Bayt trafiği Vercel'den geçmediği için
 *     4,5 MB istek sınırına takılmaz.
 *  3. Yükleme bitince uygulama dosya kimliğini sunucuya bildirir; sunucu `getUploadedFile` ile doğrular.
 *
 * Oturum açılırken `Origin` başlığı zorunludur: Google, döndürdüğü yükleme adresine tarayıcının
 * çapraz kaynaktan (CORS) PUT yapabilmesi için bu kaynağı (uygulamanın origin'i) oturuma bağlar.
 */
export async function createResumableUpload(args: {
  name: string;
  parentId: string;
  mimeType: string;
  size: number;
  /** Uygulamanın origin'i, ör. https://jvs-etsy-tool.vercel.app */
  origin: string;
  /** İzin verilen MIME türleri (varsayılan: PNG/JPEG/WebP görseller). Profil videosu için video türleri verilir. */
  allowedMimeTypes?: readonly string[];
}): Promise<{ uploadUrl: string }> {
  const name = args.name.trim();
  if (!name || name.length > 255) throw new DriveError("Dosya adı 1-255 karakter olmalı.", 400);
  const allowed: readonly string[] = args.allowedMimeTypes ?? UPLOAD_MIME_TYPES;
  if (!allowed.includes(args.mimeType)) {
    throw new DriveError(
      args.allowedMimeTypes ? "Bu dosya türü yüklenemez." : "Yalnızca PNG, JPEG veya WebP görseller yüklenebilir.",
      400,
    );
  }
  if (!Number.isInteger(args.size) || args.size <= 0) throw new DriveError("Dosya boş olamaz.", 400);
  if (args.size > MAX_UPLOAD_BYTES) throw new DriveError("Dosya çok büyük (en fazla 100 MB).", 400);
  let origin: string;
  try {
    origin = new URL(args.origin).origin;
  } catch {
    throw new DriveError("Geçersiz istek kaynağı.", 400);
  }

  const url = new URL(UPLOAD_API);
  url.searchParams.set("uploadType", "resumable");
  url.searchParams.set("supportsAllDrives", "true");
  url.searchParams.set("fields", "id,name,mimeType,size,thumbnailLink");
  const res = await request(url, {
    method: "POST",
    json: { name, parents: [assertId(args.parentId)] },
    headers: {
      "X-Upload-Content-Type": args.mimeType,
      "X-Upload-Content-Length": String(args.size),
      Origin: origin,
    },
  });
  await res.body?.cancel().catch(() => undefined);
  const uploadUrl = res.headers.get("location");
  if (!uploadUrl) throw new DriveError("Google yükleme adresi vermedi.", 502);
  return { uploadUrl };
}

/** Yükleme sonrası doğrulama: dosyanın var olduğunu ve çöpte olmadığını kontrol edip meta verisini döndürür. */
export async function getUploadedFile(fileId: string): Promise<DriveFile> {
  const f = await getFile(fileId, "id,name,mimeType,size,thumbnailLink,trashed,parents");
  if (f.trashed) throw new DriveError("Dosya Drive'da çöpe taşınmış.", 404);
  return f;
}

/**
 * Küçük bir dosyayı (bellekteki bayt) multipart olarak yükler (yedekler için). Yazma isteği: yeniden denenmez
 * (401'de jeton bir kez yenilenir).
 */
export async function uploadSmallFile(args: {
  name: string;
  parentId: string;
  mimeType: string;
  data: Uint8Array;
}): Promise<DriveFile> {
  const name = args.name.trim();
  if (!name || name.length > 255) throw new DriveError("Dosya adı 1-255 karakter olmalı.", 400);
  if (args.data.byteLength > 10 * 1024 * 1024) throw new DriveError("Dosya çok büyük (en fazla 10 MB).", 400);
  const boundary = `bkp${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const meta = JSON.stringify({ name, parents: [assertId(args.parentId)] });
  const CRLF = String.fromCharCode(13, 10);
  const body = Buffer.concat([
    Buffer.from(`--${boundary}${CRLF}Content-Type: application/json; charset=UTF-8${CRLF}${CRLF}${meta}${CRLF}--${boundary}${CRLF}Content-Type: ${args.mimeType}${CRLF}${CRLF}`),
    Buffer.from(args.data),
    Buffer.from(`${CRLF}--${boundary}--`),
  ]);
  const url = new URL(UPLOAD_API);
  url.searchParams.set("uploadType", "multipart");
  url.searchParams.set("supportsAllDrives", "true");
  url.searchParams.set("fields", "id,name,size,modifiedTime");
  let refreshed = false;
  for (;;) {
    const token = await getAccessToken(refreshed);
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
        body,
        cache: "no-store",
      });
    } catch {
      throw new DriveError("Google Drive'e ulaşılamadı. İnternet bağlantınızı kontrol edin.");
    }
    if (res.ok) return (await res.json()) as DriveFile;
    await res.body?.cancel().catch(() => undefined);
    if (res.status === 401 && !refreshed) {
      refreshed = true;
      continue;
    }
    throw errorFor(res.status);
  }
}

/**
 * Sunucudaki bayti Drive'a yukler: kucukse (<= 5 MB) multipart, buyukse sunucudan resumable oturum + tek PUT.
 * Gorsel uretimi gibi sunucuda olusan dosyalar icin (tarayici akisinda kullanilmaz).
 */
export async function uploadServerFile(args: { name: string; parentId: string; mimeType: string; data: Uint8Array }): Promise<{ id: string }> {
  if (args.data.byteLength <= 5 * 1024 * 1024) return { id: (await uploadSmallFile(args)).id };
  const { uploadUrl } = await createResumableUpload({ name: args.name, parentId: args.parentId, mimeType: args.mimeType, size: args.data.byteLength, origin: "http://localhost" });
  const res = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": args.mimeType }, body: Buffer.from(args.data) });
  if (!res.ok) throw new DriveError(`Drive yüklemeyi reddetti (${res.status}).`, res.status);
  const body = (await res.json().catch(() => ({}))) as { id?: string };
  if (!body.id) throw new DriveError("Drive yanıtı beklenmedik biçimde.", 502);
  return { id: body.id };
}
