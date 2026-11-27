// Cikti dosya adlari: kaynak adindan, ornegin "CHR-0001 - 1.png" -> "CHR-0001 - 1_vector.svg".

export type VectorExt = "svg" | "pdf" | "png";
export const VECTOR_MIME: Record<VectorExt, string> = { svg: "image/svg+xml", pdf: "application/pdf", png: "image/png" };
export const VECTOR_FOLDER = "Vektör";

/** Uzantiyi atar, dosya sistemi/Drive'da sorunlu karakterleri siler, bosluklari sadelestirir. */
export function baseNameOf(sourceName: string): string {
  const leaf = sourceName.split(/[\\/]/).pop() ?? "";
  const noExt = leaf.replace(/\.[A-Za-z0-9]{1,5}$/, "");
  const cleaned = noExt.replace(/[\x00-\x1f<>:"|?*]/g, "").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  return cleaned.slice(0, 120) || "tasarim";
}

/** `suffix`: ornegin "test" (ucretli motorun filigranli deneme sonucu) -> "ad_vector_test.svg". */
export function vectorFileName(sourceName: string, ext: VectorExt, suffix?: string): string {
  const extra = suffix ? `_${suffix.replace(/[^A-Za-z0-9-]/g, "")}` : "";
  return `${baseNameOf(sourceName)}_vector${extra}.${ext}`;
}
