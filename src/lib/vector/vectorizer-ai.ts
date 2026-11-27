// Ucretli motor: Vectorizer.ai (HTTP Basic, multipart). Anahtarlar yalnizca sunucuda okunur, istemciye gitmez.
// Belgeler: https://vectorizer.ai/api/documentation  (POST /api/v1/vectorize; mode=test ucretsiz/filigranli)
import "server-only";

const ENDPOINT = "https://api.vectorizer.ai/api/v1/vectorize";

export function isPremiumConfigured(): boolean {
  return Boolean(process.env.VECTORIZER_API_ID?.trim() && process.env.VECTORIZER_API_SECRET?.trim());
}

export class PremiumError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type PremiumMode = "test" | "production";

export async function vectorizeWithPremium(file: Blob, opts: { mode: PremiumMode; maxColors: number }): Promise<{ svg: string; creditsCharged: string | null }> {
  const id = process.env.VECTORIZER_API_ID?.trim();
  const secret = process.env.VECTORIZER_API_SECRET?.trim();
  if (!id || !secret) throw new PremiumError("Vectorizer.ai ayarlı değil.", 503);
  const form = new FormData();
  form.set("image", file, "image.png");
  form.set("mode", opts.mode);
  form.set("output.file_format", "svg");
  form.set("processing.max_colors", String(Math.min(256, Math.max(0, Math.round(opts.maxColors)))));
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` },
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(110_000),
    });
  } catch {
    throw new PremiumError("Vectorizer.ai'ye ulaşılamadı veya zaman aşımı oldu.", 504);
  }
  if (!res.ok) {
    let message = `Vectorizer.ai hata verdi (${res.status}).`;
    try {
      const body = (await res.json()) as { error?: { message?: unknown }; message?: unknown };
      const m = body.error?.message ?? body.message;
      if (typeof m === "string" && m) message = `Vectorizer.ai: ${m.slice(0, 200)}`;
    } catch {
      // Govde JSON degil: genel ileti kalir.
    }
    throw new PremiumError(message, res.status === 401 || res.status === 403 ? 502 : res.status === 429 ? 429 : 502);
  }
  const svg = await res.text();
  if (!svg.includes("<svg")) throw new PremiumError("Vectorizer.ai geçerli bir SVG döndürmedi.", 502);
  return { svg, creditsCharged: res.headers.get("x-credits-charged") };
}
