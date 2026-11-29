// Katalog yardimcilari: model kaydi (registry), olcu tablosu metni, kumas/bakim metinleri. Saf (I/O yok).
// Modeller veritabanindadir (bkz. service.ts). Sunucu `loadCatalogRegistry()` ile, istemci `registerCatalogModels()` ile kaydi doldurur;
// boylece sablon cozumu (findStyle) esitzamanli kalir.
import type { CatalogStyle } from "./types";

export type { CatalogColor, CatalogStyle } from "./types";

let registry = new Map<string, CatalogStyle>();

/** Kaydi tumuyle degistirir (sunucu: her yuklemede; istemci: sayfanin verdigi modellerle). */
export function registerCatalogModels(models: readonly CatalogStyle[]): void {
  registry = new Map(models.map((m) => [m.key, m]));
}

/** Kayitli modeller (kayit sirasiyla) */
export const registeredModels = (): CatalogStyle[] => [...registry.values()];

/** Anahtara (model kimligi) gore model; bilinmeyen/bos anahtar icin null. */
export function findStyle(key: string | null | undefined): CatalogStyle | null {
  if (!key) return null;
  return registry.get(key) ?? null;
}

/** Model kimligi bicimi (profil dogrulamasi icin; varligi sunucuda denetlenir). */
export const isCatalogStyleKey = (key: unknown): key is string => typeof key === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(key);

/** "Comfort Colors 1717" (kod yoksa "Marka Model adi") */
export const brandLabel = (s: CatalogStyle): string => (s.style ? `${s.brand} ${s.style}` : `${s.brand} ${s.name}`).trim();

/** Renk adi anahtari: kucuk harf, bosluklar sadelestirilmis (buyuk/kucuk harf ve bosluk duyarsiz eslesme). */
export const normalizeColorName = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase().replace(/\bhthr\b/g, "heather");

/** Etsy varyasyon degeri en fazla 20 karakter olabilir: uzun adlarda "Heather" -> "Hthr" kisaltilir (normalizeColorName ikisini ayni sayar). */
export const ETSY_VALUE_MAX = 20;
export function etsyColorName(name: string): string {
  const n = name.trim().replace(/\s+/g, " ");
  if ([...n].length <= ETSY_VALUE_MAX) return n;
  return n.replace(/\bHeather\b/, "Hthr");
}

// --- Olcu tablosu ------------------------------------------------------------------

/** Inc: en yakin 0.25, gereksiz sifirlar atilir (26.625 -> "26.75"). */
export function formatInches(v: number): string {
  const q = Math.round(v * 4) / 4;
  return String(Number(q.toFixed(2)));
}

/** Santimetre: tam sayiya yuvarlanir. */
export const formatCm = (inches: number): string => String(Math.round(inches * 2.54));

export type SizeChartUnit = "in" | "cm" | "both";

/** Modelin beden listesinden `wanted` ile eslesenleri (model sirasiyla); hic eslesen yoksa (ya da bos) tum bedenler. */
export function chartSizes(style: CatalogStyle, wanted?: readonly string[] | null): string[] {
  const all = style.sizes.filter((s) => style.sizeChart[s]);
  if (!wanted || wanted.length === 0) return all;
  const want = new Set(wanted.map((w) => w.trim().toLowerCase()));
  const hit = all.filter((s) => want.has(s.toLowerCase()));
  return hit.length > 0 ? hit : all;
}

function measure(inches: number, unit: SizeChartUnit): string {
  if (unit === "in") return `${formatInches(inches)} in`;
  if (unit === "cm") return `${formatCm(inches)} cm`;
  return `${formatInches(inches)} in / ${formatCm(inches)} cm`;
}

/**
 * Etsy aciklamasina uygun DUZ METIN olcu tablosu (HTML/markdown yok). Her beden bir satirdir.
 * `sizes`: yalnizca bu bedenler (eslesme yoksa tumu). Olculer duz serili kiyafet olculeridir.
 */
export function sizeChartText(style: CatalogStyle, opts: { unit?: SizeChartUnit; sizes?: readonly string[] | null } = {}): string {
  const unit = opts.unit ?? "both";
  const title = unit === "in" ? "SIZE CHART (inches)" : unit === "cm" ? "SIZE CHART (cm)" : "SIZE CHART (inches / cm)";
  const lines = [`${title} - ${brandLabel(style)}${style.fit ? `, ${style.fit}` : ""}`];
  for (const size of chartSizes(style, opts.sizes)) {
    const r = style.sizeChart[size];
    lines.push(`${size}: Width ${measure(r.width, unit)} | Length ${measure(r.length, unit)} | Sleeve ${measure(r.sleeve, unit)}`);
  }
  lines.push("Garment measurements are taken laid flat and may vary slightly. Width is measured across the chest.");
  return lines.join("\n");
}

/** "S 18.25 26.625 16.25" satirlarindan olcu tablosu (genislik, boy, kol; inc). Gecersiz satirlar atlanir. */
export function parseSizeChartText(text: string): Record<string, { width: number; length: number; sleeve: number }> {
  const out: Record<string, { width: number; length: number; sleeve: number }> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^([^\s:;|,]+)[\s:;|,]+([\d.]+)[\s;|,/]+([\d.]+)[\s;|,/]+([\d.]+)$/);
    if (!m) continue;
    const [w, l, s] = [Number(m[2]), Number(m[3]), Number(m[4])];
    if ([w, l, s].every((n) => Number.isFinite(n) && n > 0 && n < 200)) out[m[1]] = { width: w, length: l, sleeve: s };
  }
  return out;
}

/** Olcu tablosu -> duzenleme metni */
export const sizeChartToText = (chart: Record<string, { width: number; length: number; sleeve: number }>, order: readonly string[] = []): string => {
  const keys = [...order.filter((k) => chart[k]), ...Object.keys(chart).filter((k) => !order.includes(k))];
  return keys.map((k) => `${k} ${chart[k].width} ${chart[k].length} ${chart[k].sleeve}`).join("\n");
};

// --- Kumas / ozellik / bakim -----------------------------------------------------------

/** Kumas satiri */
export const fabricLine = (s: CatalogStyle): string => s.fabric;

/** Kumas + kalip + ozellikler, ilan aciklamasi icin duz metin. */
export function fabricText(s: CatalogStyle): string {
  return [s.fabric ? `Fabric: ${s.fabric}` : "", s.fit ? `Fit: ${s.fit}` : "", s.features].filter(Boolean).join("\n");
}

/** Bakim metni: modelde yazili olan; bossa Comfort Colors icin garment-dyed notu, digerlerinde bos. */
export function careText(s: CatalogStyle): string {
  if (s.care.trim()) return s.care.trim();
  if (/comfort colors/i.test(s.brand)) return "Machine wash cold inside out, tumble dry low. Garment-dyed: slight color variation is normal.";
  return "";
}

export type CatalogTemplateValues = { sizeChart: string; fabric: string; brand: string; care: string };

/** Sablon kodlari ({size_chart} {fabric} {brand} {care}) icin degerler; model yoksa hepsi bos. Model nesnesi ya da (kayitli) anahtar verilebilir. */
export function catalogTemplateValues(style: CatalogStyle | string | null | undefined, offeredSizes?: readonly string[] | null): CatalogTemplateValues {
  const s = typeof style === "string" ? findStyle(style) : (style ?? null);
  if (!s) return { sizeChart: "", fabric: "", brand: "", care: "" };
  const hasChart = Object.keys(s.sizeChart).length > 0;
  return { sizeChart: hasChart ? sizeChartText(s, { sizes: offeredSizes }) : "", fabric: fabricLine(s), brand: brandLabel(s), care: careText(s) };
}

// --- Renk uyumu --------------------------------------------------------------------------------

/** Modelin renkleri ile kutuphane renkleri arasi fark (ad duyarsiz). */
export function compareColors<C extends { name: string }>(styleColors: readonly C[], libraryNames: readonly string[]): { missing: C[]; notOffered: string[]; matched: number } {
  const lib = new Set(libraryNames.map(normalizeColorName));
  const offered = new Set(styleColors.map((c) => normalizeColorName(c.name)));
  const missing = styleColors.filter((c) => !lib.has(normalizeColorName(c.name)));
  const notOffered = libraryNames.filter((n) => !offered.has(normalizeColorName(n)));
  return { missing, notOffered, matched: styleColors.length - missing.length };
}
