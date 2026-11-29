// Model ayrintilari icin SAF yardimcilar (istemci ve sunucu): beden on ayarlari, renk siralama,
// olmayan beden-renk kombinasyonlari ve beden basina maliyet.

/** Hizli beden ekleme setleri (sirasiyla eklenir; var olanlar atlanir). */
export const SIZE_PRESETS = {
  adult: ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"],
  youth: ["YXS", "YS", "YM", "YL", "YXL"],
  toddler: ["2T", "3T", "4T", "5T"],
  baby: ["NB", "0-3M", "3-6M", "6-12M", "12-18M", "18-24M"],
} as const;
export type SizePreset = keyof typeof SIZE_PRESETS;

export const MAX_SIZES = 60;
export const MAX_SIZE_LEN = 20;

/** Bedenleri temizler: bosluk, tekrar (buyuk/kucuk harf duyarsiz), uzunluk ve sayi siniri. Sira korunur. */
export function cleanSizes(list: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const s = raw.trim().replace(/\s+/g, " ").slice(0, MAX_SIZE_LEN);
    const k = s.toLowerCase();
    if (!s || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= MAX_SIZES) break;
  }
  return out;
}

/** Yazilan metni beden kartlarina boler (virgul, noktali virgul, satir, sekme). */
export const splitSizeInput = (s: string): string[] => s.split(/[,;\n\t]+/).map((x) => x.trim()).filter(Boolean);

// --- Renk siralama ---------------------------------------------------------------------------

export const COLOR_ORDERS = ["alpha", "darkFirst", "lightFirst", "list"] as const;
export type ColorOrder = (typeof COLOR_ORDERS)[number];
type Sortable = { name: string; shade: "light" | "dark"; rank?: number };

/** alpha: A-Z; darkFirst: once koyular (her grup A-Z); lightFirst: once acik; list: ana listedeki sira. */
export function sortColors<C extends Sortable>(colors: readonly C[], order: ColorOrder): C[] {
  const az = (a: C, b: C) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  const list = [...colors];
  if (order === "list") return list.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || az(a, b));
  if (order === "alpha") return list.sort(az);
  const first = order === "darkFirst" ? "dark" : "light";
  return list.sort((a, b) => Number(b.shade === first) - Number(a.shade === first) || az(a, b));
}

// --- Beden x renk kombinasyonlari ------------------------------------------------------------

export const comboKey = (size: string, colorId: string): string => `${size}|${colorId}`;

function parseJsonArray(raw: string | null | undefined): unknown[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Kayitli "olmayan kombinasyonlar" listesi; yalnizca modelin bugunku beden ve renkleriyle eslesenler kalir. */
export function cleanUnavailable(raw: string | readonly string[] | null | undefined, sizes: readonly string[], colorIds: readonly string[]): string[] {
  const list = typeof raw === "string" || raw == null ? parseJsonArray(raw as string | null) : [...raw];
  const ok = new Set(sizes.flatMap((s) => colorIds.map((c) => comboKey(s, c))));
  return [...new Set(list.filter((x): x is string => typeof x === "string" && ok.has(x)))].sort();
}

/** Bir rengin hangi bedenlerde OLMADIGI. */
export const missingSizesFor = (unavailable: readonly string[], colorId: string): string[] =>
  unavailable.filter((k) => k.endsWith(`|${colorId}`)).map((k) => k.slice(0, k.length - colorId.length - 1));

// --- Maliyet ---------------------------------------------------------------------------------

export const MAX_COST = 1000;

/** Beden basina maliyet (USD). Gecersiz ya da modelde olmayan bedenler atilir; 2 ondalik. */
export function cleanCosts(raw: string | Record<string, unknown> | null | undefined, sizes: readonly string[]): Record<string, number> {
  let obj: Record<string, unknown> = {};
  if (typeof raw === "string") {
    try {
      const v = JSON.parse(raw) as unknown;
      if (v && typeof v === "object" && !Array.isArray(v)) obj = v as Record<string, unknown>;
    } catch {
      obj = {};
    }
  } else if (raw) obj = raw;
  const out: Record<string, number> = {};
  for (const s of sizes) {
    const n = Number(obj[s]);
    if (obj[s] !== null && obj[s] !== "" && Number.isFinite(n) && n >= 0 && n <= MAX_COST) out[s] = Math.round(n * 100) / 100;
  }
  return out;
}

/** Inc -> cm (1 ondalik). */
export const inToCm = (v: number): number => Math.round(v * 2.54 * 10) / 10;
/** cm -> inc (0.25 hassasiyet). */
export const cmToIn = (v: number): number => Math.round((v / 2.54) * 4) / 4;
