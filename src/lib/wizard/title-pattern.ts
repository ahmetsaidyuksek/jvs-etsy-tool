// Metin adimi: toplu baslik kalibi. Mevcut sablon kodlari ({sku}, {section}, {colors} ...) kullanilir;
// kalip ya kodlariyla saklanir (Etsy'ye gonderilirken cozulur) ya da simdi cozulur.
import { validateTitle } from "@/lib/etsy/limits";
import { extractCodes, resolveTemplate, type TemplateContext } from "@/lib/templates/listing-template";

export type TitlePatternResult = {
  /** Ilana yazilacak baslik */
  title: string;
  /** Gonderimde Etsy'ye gidecek (cozulmus) baslik */
  resolved: string;
  /** Taninmayan kodlar ("{foo}" bicimi) */
  unknown: string[];
  /** Bos cozulen kodlar */
  empty: string[];
  /** Engelleyici sorun kodu ya da null: bos kalip, {title} kodu, gecersiz baslik */
  error: "empty" | "title-code" | "invalid" | null;
  /** "invalid" icin Etsy kuralinin ayrintisi (Turkce kaynak metin) */
  detail: string | null;
};

/**
 * Kalibi bir ilana uygular. `resolveNow` kapaliysa baslik kalip metni olarak kalir (kodlar gonderimde cozulur);
 * acikken kodlar simdi cozulur. Baslikta {title} kullanilamaz (kendine gonderme).
 */
export function applyTitlePattern(pattern: string, ctx: TemplateContext, resolveNow: boolean): TitlePatternResult {
  const text = pattern.trim();
  if (!text) return { title: "", resolved: "", unknown: [], empty: [], error: "empty", detail: null };
  if (extractCodes(text).includes("title")) return { title: text, resolved: text, unknown: [], empty: [], error: "title-code", detail: null };
  const r = resolveTemplate(text, { ...ctx, title: "" });
  const error = validateTitle(r.text);
  return { title: resolveNow ? r.text : text, resolved: r.text, unknown: r.unknown, empty: r.empty, error: error ? "invalid" : null, detail: error };
}
