// Tarayicidan Drive'dan dosya okuma (yalnizca istemcide). Sunucu kisa omurlu, drive.file kapsamli bir jeton verir;
// dosya baytlari dogrudan Google'dan gelir (Vercel yanit siniri nedeniyle sunucudan gecmez). Jeton asla loglanmaz.
import { DRIVE_READ_URL, type ActionResult } from "./types";

export type DriveToken = { token: string; expiresAt: number };
export type TokenFetcher = () => Promise<ActionResult<DriveToken>>;

export class DriveReadError extends Error {
  constructor(
    message: string,
    public readonly status: number | null = null,
  ) {
    super(message);
    this.name = "DriveReadError";
  }
}

const DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,200}$/;
/** Jetonun bitimine bu kadar kala yenilenir. */
export const TOKEN_REFRESH_MARGIN_MS = 2 * 60_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type DriveReader = {
  fetchBlob(driveFileId: string, signal?: AbortSignal): Promise<Blob>;
};

export function createDriveReader(opts: {
  getToken: TokenFetcher;
  fetchImpl?: typeof fetch;
  now?: () => number;
  refreshMarginMs?: number;
}): DriveReader {
  const doFetch = opts.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const now = opts.now ?? Date.now;
  const margin = opts.refreshMarginMs ?? TOKEN_REFRESH_MARGIN_MS;
  let current: DriveToken | null = null;
  let inflight: Promise<DriveToken> | null = null;

  function refresh(): Promise<DriveToken> {
    // Eszamanli istekler tek yenilemeyi paylasir.
    if (!inflight) {
      inflight = opts
        .getToken()
        .then((res) => {
          if (!res.ok) throw new DriveReadError(res.error);
          current = res.data;
          return res.data;
        })
        .finally(() => {
          inflight = null;
        });
    }
    return inflight;
  }

  async function ensureToken(force = false): Promise<string> {
    if (!force && current && current.expiresAt - now() > margin) return current.token;
    return (await refresh()).token;
  }

  async function fetchBlob(driveFileId: string, signal?: AbortSignal): Promise<Blob> {
    if (!DRIVE_ID_RE.test(driveFileId)) throw new DriveReadError("Geçersiz Drive kimliği.");
    const url = `${DRIVE_READ_URL}/${encodeURIComponent(driveFileId)}?alt=media&supportsAllDrives=true`;
    let forced = false;
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw new DriveReadError("İptal edildi.");
      const token = await ensureToken(forced);
      let res: Response;
      try {
        res = await doFetch(url, { headers: { Authorization: `Bearer ${token}` }, signal, cache: "no-store" });
      } catch (err) {
        if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) throw new DriveReadError("İptal edildi.");
        if (attempt < 2) {
          await sleep(400 * 2 ** attempt);
          continue;
        }
        throw new DriveReadError("Google Drive'a ulaşılamadı.");
      }
      if (res.ok) return res.blob();
      await res.body?.cancel().catch(() => undefined);
      if (res.status === 401 && !forced) {
        forced = true; // jeton gecersiz olmus olabilir; bir kez zorla yenile
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        await sleep(400 * 2 ** attempt);
        continue;
      }
      if (res.status === 404) throw new DriveReadError("Dosya Drive'da bulunamadı (silinmiş veya erişilemiyor).", 404);
      if (res.status === 401 || res.status === 403) {
        throw new DriveReadError("Drive erişimi reddedildi. Ayarlar'dan Google bağlantısını yenileyin.", res.status);
      }
      throw new DriveReadError(`Drive dosyası okunamadı (${res.status}).`, res.status);
    }
  }

  return { fetchBlob };
}
