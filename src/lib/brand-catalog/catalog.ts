// Marka katalogu yardimcilari: model/renk arama, olcu tablosu metni, kumas/bakim metinleri. Saf (I/O yok).
import { CATALOG_STYLES } from "./data";
import type { CatalogColor, CatalogStyle } from "./types";

export { CATALOG_STYLES };
export type { CatalogColor, CatalogStyle } from "./types";

export const CATALOG_STYLE_KEYS: readonly string[] = CATALOG_STYLES.map((s) => s.key);

/** Anahtara gore model; bilinmeyen/bos anahtar icin null. */
export function findStyle(key: string | null | undefined): CatalogStyle | null {
  if (!key) return null;
  return CATALOG_STYLES.find((s) => s.key === key) ?? null;
}

export const isCatalogStyleKey = (key: unknown): key is string => typeof key === "string" && findStyle(key) !== null;

/** "Comfort Colors 1717" */
export const brandLabel = (s: CatalogStyle): string => `${s.brand} ${s.style}`;

/** Renk adi anahtari: kucuk harf, bosluklar sadelestirilmis (buyuk/kucuk harf ve bosluk duyarsiz eslesme). */
export const normalizeColorName = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase().replace(/\bhthr\b/g, "heather");

/** Etsy varyasyon degeri en fazla 20 karakter olabilir: uzun adlarda "Heather" -> "Hthr" kisaltilir (normalizeColorName ikisini ayni sayar). */
export const ETSY_VALUE_MAX = 20;
export function etsyColorName(name: string): string {
  const n = name.trim().replace(/\s+/g, " ");
  if ([...n].length <= ETSY_VALUE_MAX) return n;
  return n.replace(/\bHeather\b/, "Hthr");
}

let colorIndex: Map<string, CatalogColor> | null = null;
function index(): Map<string, CatalogColor> {
  if (!colorIndex) {
    colorIndex = new Map();
    for (const s of CATALOG_STYLES) {
      for (const c of s.colors) {
        const k = normalizeColorName(c.name);
        if (!colorIndex.has(k)) colorIndex.set(k, c);
      }
    }
  }
  return colorIndex;
}

/** Renk adina gore (tum modellerde, ilk eslesen) katalog rengi; yoksa null. `styleKey` verilirse once o modele bakilir. */
export function findColorByName(name: string, styleKey?: string | null): CatalogColor | null {
  const k = normalizeColorName(name);
  if (!k) return null;
  const own = findStyle(styleKey)?.colors.find((c) => normalizeColorName(c.name) === k);
  if (own) return own;
  return index().get(k) ?? null;
}

/** Renk adi -> tahmini hex (yoksa null). */
export const colorHexByName = (name: string, styleKey?: string | null): string | null => findColorByName(name, styleKey)?.hex ?? null;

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
  const lines = [`${title} - ${brandLabel(style)}, ${style.fit}`];
  for (const size of chartSizes(style, opts.sizes)) {
    const r = style.sizeChart[size];
    lines.push(`${size}: Width ${measure(r.width, unit)} | Length ${measure(r.length, unit)} | Sleeve ${measure(r.sleeve, unit)}`);
  }
  lines.push("Garment measurements are taken laid flat and may vary slightly. Width is measured across the chest.");
  return lines.join("\n");
}

// --- Kumas / ozellik / bakim -----------------------------------------------------------

/** Kumas satiri: "6.1 oz/yd2, 100% ring spun US cotton, ..." */
export const fabricLine = (s: CatalogStyle): string => s.fabric;

/** Kumas + kalip + ozellikler, ilan aciklamasi icin duz metin. */
export function fabricText(s: CatalogStyle): string {
  return [`Fabric: ${s.fabric}`, `Fit: ${s.fit}`, s.features].filter(Boolean).join("\n");
}

/** Kisa bakim metni: Comfort Colors = garment-dyed; Gildan = standart pamuk. */
export function careText(s: CatalogStyle): string {
  if (s.brand === "Comfort Colors") return "Machine wash cold inside out, tumble dry low. Garment-dyed: slight color variation is normal.";
  return "Machine wash cold inside out, tumble dry low.";
}

export type CatalogTemplateValues = { sizeChart: string; fabric: string; brand: string; care: string };

/** Sablon kodlari ({size_chart} {fabric} {brand} {care}) icin degerler; model yoksa hepsi bos. */
export function catalogTemplateValues(styleKey: string | null | undefined, offeredSizes?: readonly string[] | null): CatalogTemplateValues {
  const s = findStyle(styleKey);
  if (!s) return { sizeChart: "", fabric: "", brand: "", care: "" };
  return { sizeChart: sizeChartText(s, { sizes: offeredSizes }), fabric: fabricLine(s), brand: brandLabel(s), care: careText(s) };
}

// --- Renk uyumu --------------------------------------------------------------------------------

/** Modelin renkleri ile kutuphane renkleri arasi fark (ad duyarsiz). */
export function compareColors(style: CatalogStyle, libraryNames: readonly string[]): { missing: CatalogColor[]; notOffered: string[]; matched: number } {
  const lib = new Set(libraryNames.map(normalizeColorName));
  const offered = new Set(style.colors.map((c) => normalizeColorName(c.name)));
  const missing = style.colors.filter((c) => !lib.has(normalizeColorName(c.name)));
  const notOffered = libraryNames.filter((n) => !offered.has(normalizeColorName(n)));
  return { missing, notOffered, matched: style.colors.length - missing.length };
}
