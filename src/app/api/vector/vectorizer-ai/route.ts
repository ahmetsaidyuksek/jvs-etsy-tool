import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { PREMIUM_MAX_BYTES } from "@/lib/vector/options";
import { PremiumError, isPremiumConfigured, vectorizeWithPremium } from "@/lib/vector/vectorizer-ai";

export const maxDuration = 120;

const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp"]);

/**
 * POST /api/vector/vectorizer-ai — gorseli Vectorizer.ai'ye iletir (yalnizca oturum + ortam degiskenleri varken).
 * Govde: multipart {image, mode: "test"|"production", colors}. Yanit: {svg, mode, creditsCharged}. Hicbir sey saklanmaz.
 * Anahtarlar istemciye gitmez. Gorsel en fazla 4 MB (Vercel govde sinirinin altinda).
 */
export async function POST(request: NextRequest) {
  await requireSession();
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
  if (!isPremiumConfigured()) return fail("Vectorizer.ai ayarlı değil (VECTORIZER_API_ID / VECTORIZER_API_SECRET).", 503);
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > PREMIUM_MAX_BYTES + 64 * 1024) return fail("Görsel çok büyük (en fazla 4 MB).", 413);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("Geçersiz istek.", 400);
  }
  const image = form.get("image");
  if (!(image instanceof Blob) || image.size === 0) return fail("Görsel eksik.", 400);
  if (image.size > PREMIUM_MAX_BYTES) return fail("Görsel çok büyük (en fazla 4 MB).", 413);
  if (!ALLOWED.has(image.type)) return fail("Yalnızca PNG, JPEG veya WebP kabul edilir.", 400);
  const mode = form.get("mode") === "production" ? "production" : "test";
  const colors = Number(form.get("colors") ?? 0);
  try {
    const out = await vectorizeWithPremium(image, { mode, maxColors: Number.isFinite(colors) ? colors : 0 });
    return NextResponse.json({ svg: out.svg, mode, creditsCharged: out.creditsCharged }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PremiumError) return fail(e.message, e.status);
    return fail("Vektörleştirme başarısız.", 500);
  }
}
