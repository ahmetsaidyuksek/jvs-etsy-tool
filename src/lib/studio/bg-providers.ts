// Harici arka plan kaldirma servisleri (istege bagli). Anahtar ortam degiskeninde tanimliysa acilir; yoksa yerel temizlik kullanilir.
// remove.bg: POST https://api.remove.bg/v1.0/removebg (X-Api-Key, multipart image_file, size=full, format=png)
// Photoroom: POST https://sdk.photoroom.com/v1/segment (x-api-key, multipart image_file)
import "server-only";

export const BG_PROVIDERS = ["removebg", "photoroom"] as const;
export type BgProvider = (typeof BG_PROVIDERS)[number];

const ENV: Record<BgProvider, string> = { removebg: "REMOVE_BG_API_KEY", photoroom: "PHOTOROOM_API_KEY" };
/** Tahmini gorsel basi maliyet (USD); fiyat tablosu: src/lib/studio/pricing.ts */
const COST: Record<BgProvider, number> = { removebg: 0.21, photoroom: 0.02 };

export const isBgProvider = (v: unknown): v is BgProvider => typeof v === "string" && (BG_PROVIDERS as readonly string[]).includes(v);

export function configuredBgProviders(): BgProvider[] {
  return BG_PROVIDERS.filter((p) => Boolean(process.env[ENV[p]]?.trim()));
}

export class BgProviderError extends Error {
  constructor(message: string, readonly status: number | null = null) {
    super(message);
    this.name = "BgProviderError";
  }
}

export async function removeBackgroundWith(provider: BgProvider, data: Buffer, mimeType: string): Promise<{ data: Buffer; costUsd: number }> {
  const key = process.env[ENV[provider]]?.trim();
  if (!key) throw new BgProviderError(`${ENV[provider]} tanımlı değil.`);
  const form = new FormData();
  form.append("image_file", new Blob([new Uint8Array(data)], { type: mimeType }), mimeType === "image/jpeg" ? "image.jpg" : "image.png");
  let url: string;
  const headers: Record<string, string> = {};
  if (provider === "removebg") {
    url = "https://api.remove.bg/v1.0/removebg";
    headers["X-Api-Key"] = key;
    form.append("size", "full");
    form.append("format", "png");
  } else {
    url = "https://sdk.photoroom.com/v1/segment";
    headers["x-api-key"] = key;
  }
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers, body: form, cache: "no-store" });
  } catch {
    throw new BgProviderError("Servise bağlanılamadı.");
  }
  if (!res.ok) {
    const text = (await res.text().catch(() => "")).slice(0, 300);
    throw new BgProviderError(`${provider} hata verdi (${res.status}) ${text}`.trim(), res.status);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength < 100) throw new BgProviderError("Servis boş yanıt döndü.");
  return { data: buf, costUsd: COST[provider] };
}
