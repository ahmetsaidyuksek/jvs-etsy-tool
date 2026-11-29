// Ilan sablon kodlari ({title}, {sku}, {colors} ...). Saf ve istemci-guvenli (I/O yok).
// Sablon metni profilde/ilanda OLDUGU GIBI saklanir; kodlar Etsy'ye gonderilirken (canli) cozulur.
import { priceMatrixKey, type PriceMatrixEntry } from "@/lib/listing-types";
import { catalogTemplateValues, catalogTemplateValuesMulti, type CatalogTemplateValues } from "@/lib/brand-catalog/catalog";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";
import { identifyAxes, type InventoryOpts } from "@/lib/sync/inventory";

export type TemplateCode = "title" | "sku" | "design" | "section" | "designs" | "colors" | "sizes" | "variations" | "price" | "min_price" | "size_chart" | "fabric" | "brand" | "care" | "models" | "availability";

export const TEMPLATE_CODES: { code: TemplateCode; description: string; example: string }[] = [
  { code: "title", description: "İlanın güncel başlığı (başlıkta kullanılamaz)", example: "Retro Sunset Graphic Tee" },
  { code: "sku", description: "SKU kodu", example: "CHR-0005" },
  { code: "design", description: "{sku} ile aynı (eski kod)", example: "CHR-0005" },
  { code: "section", description: "Bölüm adı", example: "Halloween" },
  { code: "designs", description: "SKU'daki tasarım sayısı", example: "3" },
  { code: "colors", description: "Açık renkler (virgülle ayrılmış)", example: "Black, White, Navy" },
  { code: "sizes", description: "Açık bedenler (virgülle ayrılmış)", example: "S, M, L, XL" },
  { code: "variations", description: "Tüm açık varyasyonlar (1-3): ad ve değerler", example: "Size: S, M, L; Color: Black, White" },
  { code: "price", description: "İlanın taban fiyatı", example: "$29.98" },
  { code: "min_price", description: "Açık kombinasyonlar arasındaki en düşük fiyat", example: "$29.98" },
  { code: "size_chart", description: "Beden ölçü tablosu (profilin boş ürün modeli; yalnızca sunulan bedenler)", example: "SIZE CHART (inches / cm) ..." },
  { code: "fabric", description: "Kumaş satırı (boş ürün modeli)", example: "6.1 oz/yd2, 100% ring spun US cotton" },
  { code: "brand", description: "Marka ve model (boş ürün modeli)", example: "Comfort Colors 1717" },
  { code: "care", description: "Kısa bakım metni (boş ürün modeli)", example: "Machine wash cold inside out, tumble dry low." },
  { code: "models", description: "Model listesi: marka, kod, ad, kumaş, kalıp (boş ürün modeli)", example: "Comfort Colors 1717 Heavyweight Tee — 6.1 oz, 100% cotton · Relaxed Fit" },
  { code: "availability", description: "Olmayan beden-renk kombinasyonları (modeldeki tablo; yalnızca sunulan bedenler)", example: "Pepper: not available in 3XL" },
];

const KNOWN = new Set<string>(TEMPLATE_CODES.map((c) => c.code));
const CODE_RE = /\{([A-Za-z_]+)\}/g;

/** Metindeki kodlar (kucuk harfe cevrilmis, tekrarsiz, gorunme sirasiyla; bilinmeyenler dahil). */
export function extractCodes(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CODE_RE)) {
    const c = m[1].toLowerCase();
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

export type TemplateContext = {
  title: string;
  sku: string;
  section: string;
  designs: number | null;
  colors: string[];
  sizes: string[];
  /** Tum varyasyonlar (en fazla 3) ve acik degerleri, ilandaki sirayla */
  variations?: { name: string; values: string[] }[];
  /** Sent */
  priceCents: number | null;
  /** Sent */
  minPriceCents: number | null;
  /** Marka katalogu degerleri ({size_chart} {fabric} {brand} {care}); profilde model yoksa yok/bos */
  catalog?: CatalogTemplateValues;
};

export const formatUsdCents = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export type TemplateResult = {
  text: string;
  /** Taninmayan kodlar, "{foo}" bicimi (kucuk harf, tekrarsiz) */
  unknown: string[];
  /** Taninan ama bos cozulen kodlar ("{section}" gibi) */
  empty: string[];
};

function valueOf(code: TemplateCode, ctx: TemplateContext): string {
  switch (code) {
    case "title":
      return ctx.title;
    case "sku":
    case "design":
      return ctx.sku;
    case "section":
      return ctx.section;
    case "designs":
      return ctx.designs == null ? "" : String(ctx.designs);
    case "colors":
      return ctx.colors.join(", ");
    case "sizes":
      return ctx.sizes.join(", ");
    case "variations":
      return (ctx.variations ?? [])
        .filter((v) => v.values.length > 0)
        .map((v) => `${v.name}: ${v.values.join(", ")}`)
        .join("; ");
    case "price":
      return ctx.priceCents == null ? "" : formatUsdCents(ctx.priceCents);
    case "min_price":
      return ctx.minPriceCents == null ? "" : formatUsdCents(ctx.minPriceCents);
    case "size_chart":
      return ctx.catalog?.sizeChart ?? "";
    case "fabric":
      return ctx.catalog?.fabric ?? "";
    case "brand":
      return ctx.catalog?.brand ?? "";
    case "care":
      return ctx.catalog?.care ?? "";
    case "models":
      return ctx.catalog?.models ?? "";
    case "availability":
      return ctx.catalog?.availability ?? "";
  }
}

/** Kodlari baglamla cozer; bilinmeyen kodlar metinde aynen kalir ve `unknown`a yazilir. */
export function resolveTemplate(text: string, ctx: TemplateContext): TemplateResult {
  const unknown: string[] = [];
  const empty: string[] = [];
  const out = text.replace(CODE_RE, (whole, raw: string) => {
    const code = raw.toLowerCase();
    if (!KNOWN.has(code)) {
      if (!unknown.includes(`{${code}}`)) unknown.push(`{${code}}`);
      return whole;
    }
    const v = valueOf(code as TemplateCode, ctx);
    if (v === "" && !empty.includes(`{${code}}`)) empty.push(`{${code}}`);
    return v;
  });
  return { text: out, unknown, empty };
}

/** Basliga ozgu kural: {title} baslikta kullanilamaz (kendine gonderme). Hata yoksa null. */
export function validateTitleTemplate(title: string, t: TFunction = DEFAULT_T): string | null {
  return extractCodes(title).includes("title") ? t("lim.titleCode") : null;
}

export const unknownCodeWarning = (code: string) => DEFAULT_T("lim.unknownCode", { code });
/** Cevrilmis uyari: `.map(unknownCodeWarningT(t))`. */
export const unknownCodeWarningT = (t: TFunction) => (code: string) => t("lim.unknownCode", { code });

type VariationLike = { propertyName: string; value: string; isEnabled?: boolean; price?: number | null };

export type TemplateListingData = {
  title: string;
  /** Sent */
  price: number;
  variations: readonly VariationLike[];
  priceMatrix: readonly PriceMatrixEntry[];
};

export type TemplateExtra = {
  skuCode?: string | null;
  sectionName?: string | null;
  designCount?: number | null;
  /** Profilin katalog modeli: model kimligi (sunucuda loadCatalogRegistry() ile cozulur) ya da cozulmus model; yoksa katalog kodlari bos */
  catalogStyle?: string | CatalogStyle | null;
  /** Cok modelli profil: [{ id, label }] (2+ ise kodlar model basina gruplanir) */
  catalogModels?: readonly { id: string; label: string }[] | null;
};

/**
 * Ilan verisinden (sent) baglam uretir. Beden/renk ekseni push envanteriyle ayni kuralla belirlenir (identifyAxes).
 * Etkin kombinasyon: fiyat matrisinde enabled !== false VE kombinasyondaki her degerin isEnabled'i acik.
 * Kombinasyon fiyati: matris > varyasyon degeri fiyati > ilan fiyati.
 */
export function buildTemplateContext(l: TemplateListingData, extra: TemplateExtra = {}, opts: InventoryOpts = {}): TemplateContext {
  const groups = new Map<string, VariationLike[]>();
  for (const v of l.variations) groups.set(v.propertyName, [...(groups.get(v.propertyName) ?? []), v]);
  const props = [...groups.entries()].map(([name, values]) => ({ name, values }));
  const matrix = new Map(l.priceMatrix.map((m) => [priceMatrixKey(m.keys), m]));

  let combos: VariationLike[][] = [[]];
  for (const p of props) combos = combos.flatMap((c) => p.values.map((v) => [...c, v]));

  const enabled: { combo: VariationLike[]; cents: number }[] = [];
  for (const combo of combos) {
    const entry = matrix.get(priceMatrixKey(combo.map((v) => v.value)));
    const on = entry?.enabled !== false && combo.every((v) => v.isEnabled !== false);
    if (!on) continue;
    const cents = entry?.priceCents ?? combo.map((v) => v.price).find((p): p is number => p != null) ?? l.price;
    enabled.push({ combo, cents });
  }

  const axes = identifyAxes(props, opts);
  const valuesOf = (idx: number | undefined): string[] => {
    if (idx === undefined) return [];
    const out: string[] = [];
    for (const v of props[idx].values) {
      if (out.includes(v.value)) continue;
      if (enabled.some((e) => e.combo[idx]?.value === v.value)) out.push(v.value);
    }
    return out;
  };

  const minPriceCents = props.length === 0 ? l.price : enabled.length > 0 ? Math.min(...enabled.map((e) => e.cents)) : null;
  return {
    title: l.title,
    sku: (extra.skuCode ?? "").trim(),
    section: (extra.sectionName ?? "").trim(),
    designs: extra.designCount ?? null,
    colors: valuesOf(axes.color),
    sizes: valuesOf(axes.size),
    variations: props.map((p, i) => ({ name: p.name, values: valuesOf(i) })),
    priceCents: l.price,
    minPriceCents,
    catalog: (extra.catalogModels && extra.catalogModels.length > 1 ? catalogTemplateValuesMulti(extra.catalogModels, valuesOf(axes.size)) : null) ?? catalogTemplateValues(extra.catalogStyle, valuesOf(axes.size)),
  };
}

/**
 * Ilanin Etsy'ye gidecek baslik/aciklamasi (canli onizleme ve gonderim ayni fonksiyonu kullanir).
 * Basliktaki {title} cozulmez (hata olarak ayri bildirilir); baslik icin bos deger kullanilir.
 */
export function resolveListingTexts(
  l: TemplateListingData & { description: string },
  extra: TemplateExtra = {},
  opts: InventoryOpts = {},
): { title: string; description: string; unknown: string[]; empty: string[]; titleError: string | null } {
  const ctx = buildTemplateContext(l, extra, opts);
  const titleError = validateTitleTemplate(l.title);
  const t = resolveTemplate(l.title, { ...ctx, title: "" });
  // {title} aciklamada COZULMUS basligi verir (baslikta sablon kodu varsa o da cozulmus olur)
  const d = resolveTemplate(l.description, { ...ctx, title: t.text });
  return {
    title: t.text,
    description: d.text,
    unknown: [...new Set([...t.unknown, ...d.unknown])],
    empty: [...new Set([...t.empty.filter((c) => c !== "{title}"), ...d.empty])],
    titleError,
  };
}
