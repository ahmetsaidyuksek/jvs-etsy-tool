// Cikti dosya adlari: "CHR-0001 - 1.jpg" -> "CHR-0001 - 1_temiz.png"; Drive'da SKU klasoru altinda "Temiz".

export const CLEAN_FOLDER = "Temiz";
export const CLEAN_MIME = "image/png";
export const CLEAN_SUFFIX = "_temiz";
export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_INPUT_BYTES = 40 * 1024 * 1024;
export const MAX_SIDE = 8000;

/** Uzantiyi atar, dosya sistemi/Drive'da sorunlu karakterleri siler, bosluklari sadelestirir. */
export function baseNameOf(sourceName: string): string {
  const leaf = sourceName.split(/[\\/]/).pop() ?? "";
  const noExt = leaf.replace(/\.[A-Za-z0-9]{1,5}$/, "");
  const cleaned = noExt.replace(/[\x00-\x1f<>:"|?*]/g, "").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  return cleaned.slice(0, 120) || "tasarim";
}

export function cleanFileName(sourceName: string): string {
  return `${baseNameOf(sourceName)}${CLEAN_SUFFIX}.png`;
}

/** ZIP icinde ayni ad iki kez olmasin: "a_temiz.png", "a_temiz (2).png". */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const key = n.toLowerCase();
    const c = (seen.get(key) ?? 0) + 1;
    seen.set(key, c);
    return c === 1 ? n : n.replace(/\.png$/i, ` (${c}).png`);
  });
}
