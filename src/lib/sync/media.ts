import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { MAX_IMAGE_DOWNLOAD_BYTES, MAX_VIDEO_DOWNLOAD_BYTES, downloadFile, getFile } from "@/lib/drive/client";
import { SyncError } from "./errors";

export { MAX_IMAGE_DOWNLOAD_BYTES, MAX_VIDEO_DOWNLOAD_BYTES };

/** Etsy gorsel formatlari. WebP bilerek yok: sunucuda donusturucu yok (yeni bagimlilik eklenmedi); yukleme
 *  sirasinda tarayicida JPEG'e cevriliyor, mockup motoru zaten JPEG uretir. */
export const ETSY_IMAGE_MIME: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif" };

export type MediaMeta = { name: string; mimeType: string; size: number | null };
export type MediaBlob = { body: Buffer; contentType: string };

/** Gorsel/video kaynagi. Gercek uygulama Drive + (eski satirlar icin) SSRF korumali http(s); testler sahte enjekte eder. */
export interface MediaSource {
  describeDrive(fileId: string): Promise<MediaMeta>;
  downloadDrive(fileId: string, maxBytes: number): Promise<MediaBlob>;
  describeUrl(url: string): Promise<MediaMeta>;
  downloadUrl(url: string, maxBytes: number): Promise<MediaBlob>;
}

// --- SSRF korumali http(s) indirme (eski, harici adresli gorsel satirlari) ----------

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const l = ip.toLowerCase();
  if (l.startsWith("::ffff:")) return isPrivateAddress(l.slice(7));
  return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80");
}

async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SyncError("Görsel adresi geçersiz.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new SyncError("Görsel adresi yalnızca http/https olabilir.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) {
    throw new SyncError("Görsel adresine erişilemiyor (özel veya çözümlenemeyen adres).");
  }
  return url;
}

async function openUrl(rawUrl: string): Promise<Response> {
  let url = await assertPublicUrl(rawUrl);
  let res: Response | undefined;
  for (let hop = 0; hop < 4; hop++) {
    res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000), cache: "no-store" });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      await res.body?.cancel().catch(() => undefined);
      url = await assertPublicUrl(new URL(loc, url).toString());
      continue;
    }
    break;
  }
  if (!res || !res.ok) throw new SyncError(`Görsel indirilemedi (HTTP ${res?.status ?? "?"}).`);
  return res;
}

function typeOf(res: Response): string {
  return (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
}

export const realMediaSource: MediaSource = {
  async describeDrive(fileId) {
    const f = await getFile(fileId, "id,name,mimeType,size,trashed");
    if (f.trashed) throw new SyncError("Drive dosyası çöp kutusunda.");
    return { name: f.name, mimeType: f.mimeType ?? "application/octet-stream", size: f.size ? Number(f.size) : null };
  },
  async downloadDrive(fileId, maxBytes) {
    const r = await downloadFile(fileId, maxBytes);
    return { body: r.body, contentType: r.contentType };
  },
  async describeUrl(url) {
    const res = await openUrl(url);
    await res.body?.cancel().catch(() => undefined);
    const declared = Number(res.headers.get("content-length"));
    return { name: new URL(url).pathname.split("/").pop() || "image", mimeType: typeOf(res), size: Number.isFinite(declared) && declared > 0 ? declared : null };
  },
  async downloadUrl(url, maxBytes) {
    const res = await openUrl(url);
    const contentType = typeOf(res);
    if (!contentType.startsWith("image/")) throw new SyncError("Adres bir görsel döndürmedi (image/* bekleniyor).");
    const declared = Number(res.headers.get("content-length"));
    if (declared > maxBytes) throw new SyncError("Görsel boyut sınırını aşıyor.");
    const reader = res.body?.getReader();
    if (!reader) throw new SyncError("Görsel gövdesi okunamadı.");
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new SyncError("Görsel boyut sınırını aşıyor.");
      }
      chunks.push(value);
    }
    return { body: Buffer.concat(chunks), contentType };
  },
};

/** Dosya adini guvenli ASCII'ye indirger ve mime'a uygun uzanti ekler. */
export function safeFileName(name: string, fallbackBase: string, ext: string): string {
  const base = name
    .replace(/\.[A-Za-z0-9]{1,5}$/, "")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return `${base || fallbackBase}.${ext}`;
}
