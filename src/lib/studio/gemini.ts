// Google Gemini API istemcisi (yalnizca sunucu). generateContent (v1beta) ile metin ve gorsel uretimi.
// Anahtar: GEMINI_API_KEY (Vercel ortam degiskeni). Anahtar hicbir zaman istemciye gonderilmez, gunluge yazilmaz.
import "server-only";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 240_000;

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
    /** i18n anahtari (studio.err.*) */
    readonly key: string = "studio.err.api",
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

export const isGeminiConfigured = (): boolean => Boolean(process.env.GEMINI_API_KEY?.trim());

function apiKey(): string {
  const k = process.env.GEMINI_API_KEY?.trim();
  if (!k) throw new GeminiError("GEMINI_API_KEY tanımlı değil.", null, "studio.err.noKey");
  return k;
}

type Part = { text?: string; inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } };
type GenerateResponse = {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
};

async function call(model: string, body: unknown): Promise<GenerateResponse> {
  if (!/^[a-z0-9.\-]{3,80}$/i.test(model)) throw new GeminiError("Geçersiz model adı.", 400, "studio.err.model");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof GeminiError) throw err;
    throw new GeminiError(ctrl.signal.aborted ? "Gemini yanıt vermedi (zaman aşımı)." : "Gemini'ye bağlanılamadı.", null, "studio.err.network");
  } finally {
    clearTimeout(timer);
  }
  const json = (await res.json().catch(() => ({}))) as GenerateResponse;
  if (!res.ok) {
    const msg = (json.error?.message ?? `HTTP ${res.status}`).slice(0, 300);
    const key = res.status === 401 || res.status === 403 ? "studio.err.auth" : res.status === 429 ? "studio.err.rate" : res.status === 404 ? "studio.err.model" : "studio.err.api";
    throw new GeminiError(msg, res.status, key);
  }
  if (json.promptFeedback?.blockReason) throw new GeminiError(`Engellendi: ${json.promptFeedback.blockReason}`, 400, "studio.err.blocked");
  return json;
}

const partsOf = (r: GenerateResponse): Part[] => r.candidates?.[0]?.content?.parts ?? [];

/** Metin uretimi. `json` ise yanit JSON olarak istenir (responseMimeType). */
export async function generateText(args: { model: string; system: string; user: string; json?: boolean; temperature?: number; images?: { data: Buffer; mimeType: string }[] }): Promise<string> {
  const parts: unknown[] = [{ text: args.user }];
  for (const img of args.images ?? []) parts.push({ inlineData: { mimeType: img.mimeType, data: img.data.toString("base64") } });
  const r = await call(args.model, {
    systemInstruction: { parts: [{ text: args.system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature: args.temperature ?? 0.9, ...(args.json ? { responseMimeType: "application/json" } : {}) },
  });
  const text = partsOf(r)
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) throw new GeminiError("Gemini boş yanıt döndü.", null, "studio.err.empty");
  return text;
}

export type GeneratedImage = { data: Buffer; mimeType: string; note: string };

/** Gorsel uretimi / duzenleme. `inputImage` verilirse o gorsel duzenlenir (varyant, renk, leke duzeltme). */
export async function generateImage(args: {
  model: string;
  prompt: string;
  aspectRatio?: string;
  imageSize?: string;
  inputImage?: { data: Buffer; mimeType: string } | null;
}): Promise<GeneratedImage> {
  const parts: unknown[] = [{ text: args.prompt }];
  if (args.inputImage) parts.push({ inlineData: { mimeType: args.inputImage.mimeType, data: args.inputImage.data.toString("base64") } });
  const imageConfig: Record<string, string> = {};
  if (args.aspectRatio) imageConfig.aspectRatio = args.aspectRatio;
  // Eski 2.5 modeli boyut secenegi almaz; 1K varsayilandir.
  if (args.imageSize && args.imageSize !== "1K" && !args.model.startsWith("gemini-2.5")) imageConfig.imageSize = args.imageSize;
  const r = await call(args.model, {
    contents: [{ role: "user", parts }],
    generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig },
  });
  let note = "";
  for (const p of partsOf(r)) {
    const blob = p.inlineData ?? (p.inline_data ? { mimeType: p.inline_data.mime_type, data: p.inline_data.data } : undefined);
    if (blob?.data) return { data: Buffer.from(blob.data, "base64"), mimeType: blob.mimeType || "image/png", note };
    if (p.text) note += p.text;
  }
  throw new GeminiError(note ? `Görsel dönmedi: ${note.slice(0, 200)}` : "Gemini görsel döndürmedi.", null, "studio.err.noImage");
}
