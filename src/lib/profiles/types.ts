// Profil tipleri ve dogrulama. Client ve server tarafinda kullanilir; "server-only" icermez.
// Girdide (profileInputSchema) fiyatlar DOLAR; DTO'da (ProfileDTO) SENT'tir.
import { z } from "zod";
import {
  DIMENSION_UNITS,
  WEIGHT_UNITS,
  WHEN_MADE,
  WHO_MADE,
  attributeInputSchema,
  materialsSchema,
  PRICE_VARY_ON,
  parsePriceVaryOn,
  quantityNumber,
  stylesSchema,
  tagsSchema,
  usdPrice,
  type DimensionUnit,
  type ListingAttribute,
  type PriceVaryOn,
  type WeightUnit,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";
import {
  parsePersonalizationConfig,
  personalizationConfigSchema,
  type PersonalizationConfig,
} from "@/lib/personalization";
import { MAX_PRODUCTS, QUANTITY_MAX, VARIATION_OPTIONS_MAX, validateVariationValue } from "@/lib/etsy/limits";
import { refineWith } from "@/lib/etsy/zod";
import { isCatalogStyleKey } from "@/lib/brand-catalog/catalog";
import { variationsInputSchema } from "@/lib/variations/schema";
import type { VariationModel } from "@/lib/variations/types";

export const MAX_SIZES = 30;
export const MAX_COLORS = VARIATION_OPTIONS_MAX;
/** Etsy: bir ilanda en fazla 400 urun (beden x renk). Tek kaynak: etsy/limits.ts */
export { MAX_PRODUCTS };

export const SHADES = ["light", "dark"] as const;
export type Shade = (typeof SHADES)[number];

export const INK_TONES = ["any", "light", "dark"] as const;
export type InkTone = (typeof INK_TONES)[number];

export type SizeOption = {
  value: string;
  /** Bu bedenin kendi satis fiyati (sent); null ise baz fiyat */
  priceCents: number | null;
  /** Bu bedenin kendi uretim maliyeti (sent); null ise baz maliyet */
  costCents: number | null;
};

/** Fiyat kipi tipleri tek kaynaktan (listing-types.ts) gelir. */
export { PRICE_VARY_ON, PRICE_VARY_LABELS, type PriceVaryOn } from "@/lib/listing-types";

export type ColorOption = {
  value: string;
  shade: Shade;
  /** Renge gore fiyat kipinde bu rengin satis fiyati (sent); yoksa/null ise baz fiyat */
  priceCents?: number | null;
  /** Renge gore fiyat kipinde bu rengin uretim maliyeti (sent) */
  costCents?: number | null;
};

/**
 * Beden x renk hucresi icin fiyat/maliyet gecersiz kilma (null = beden/baz degeri).
 * enabled:false = bu kombinasyon sunulmaz (yoksa etkin).
 */
export type CellOverride = {
  size: string;
  color: string;
  priceCents: number | null;
  costCents: number | null;
  enabled?: boolean;
};

export type ProfileDTO = {
  shopChoiceRequired?: boolean;
  id: string;
  name: string;
  isActive: boolean;
  titleTemplate?: string;
  description: string;
  /** Baz fiyat, sent */
  price: number;
  quantity: number;
  sizeName: string;
  sizes: SizeOption[];
  colorName: string;
  colors: ColorOption[];
  taxonomyId: number | null;
  shippingProfileId: string | null;
  returnPolicyId: string | null;
  readinessStateId: string | null;
  productionPartnerIds: string[];
  materials: string[];
  whoMade: WhoMade;
  whenMade: WhenMade;
  isDigital: boolean;
  isSupply: boolean;
  tags: string[];
  styles: string[];
  itemWeight: number | null;
  itemLength: number | null;
  itemWidth: number | null;
  itemHeight: number | null;
  itemWeightUnit: WeightUnit | null;
  itemDimensionsUnit: DimensionUnit | null;
  shouldAutoRenew: boolean;
  isTaxable: boolean;
  attributes: ListingAttribute[];
  personalization: PersonalizationConfig;
  cellOverrides: CellOverride[];
  /** Fiyat neye gore degisir; null = eski davranis (hucre > beden > baz) / fiyatlardan cikar */
  priceVaryOn: PriceVaryOn | null;
  /**
   * GENEL varyasyon modeli (1-3 varyasyon) — gercek kaynak. Yukaridaki sizes/colors/cellOverrides/priceVaryOn
   * bunun eski iki eksenli GORUNUMUDUR (variations/legacy.ts); 3. varyasyon bu gorunume sigmaz.
   */
  variationModel: VariationModel;
  baseCostCents: number | null;
  buyerShippingCents: number | null;
  notes: string | null;
  /** Marka katalogu modeli (ornegin "cc-1717"); null = yok */
  catalogStyle: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ProfileListItemDTO = ProfileDTO & { listingCount: number };

// --- JSON okuma (veritabani string'leri) --------------------------------------

function parseArray(value: string | null | undefined): unknown[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function centsOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
}

export function parseSizeOptions(json: string | null | undefined): SizeOption[] {
  const out: SizeOption[] = [];
  for (const item of parseArray(json)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    if (typeof o.value !== "string" || !o.value.trim()) continue;
    out.push({ value: o.value, priceCents: centsOrNull(o.priceCents), costCents: centsOrNull(o.costCents) });
  }
  return out;
}

export function parseColorOptions(json: string | null | undefined): ColorOption[] {
  const out: ColorOption[] = [];
  for (const item of parseArray(json)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    if (typeof o.value !== "string" || !o.value.trim()) continue;
    const color: ColorOption = { value: o.value, shade: o.shade === "dark" ? "dark" : "light" };
    const price = centsOrNull(o.priceCents);
    const cost = centsOrNull(o.costCents);
    if (price != null && price > 0) color.priceCents = price;
    if (cost != null) color.costCents = cost;
    out.push(color);
  }
  return out;
}

export function parseCellOverrides(json: string | null | undefined): CellOverride[] {
  const out: CellOverride[] = [];
  for (const item of parseArray(json)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    if (typeof o.size !== "string" || typeof o.color !== "string") continue;
    const price = centsOrNull(o.priceCents);
    const cost = centsOrNull(o.costCents);
    const disabled = o.enabled === false;
    if (price == null && cost == null && !disabled) continue;
    const cell: CellOverride = { size: o.size, color: o.color, priceCents: price != null && price > 0 ? price : null, costCents: cost };
    if (disabled) cell.enabled = false;
    out.push(cell);
  }
  return out;
}

export function parseProfileAttributes(json: string | null | undefined): ListingAttribute[] {
  const out: ListingAttribute[] = [];
  for (const item of parseArray(json)) {
    const parsed = attributeInputSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

export { parsePersonalizationConfig, parsePriceVaryOn };

// --- Dogrulama ---------------------------------------------------------------

const sizeInputSchema = z.object({
  value: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Size name"))),
  /** Dolar; bos ise baz fiyat */
  price: usdPrice("Size price").nullable().optional(),
  /** Dolar; bos ise baz maliyet */
  cost: z.number("Size cost must be numeric").min(0, "Cost cannot be negative").max(100000).nullable().optional(),
});

const colorInputSchema = z.object({
  value: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Color name"))),
  shade: z.enum(SHADES, "Tone must be light or dark"),
  /** Dolar; renge gore fiyat kipinde. Bos ise baz fiyat */
  price: usdPrice("Color price").nullable().optional(),
  /** Dolar; renge gore fiyat kipinde. Bos ise baz maliyet */
  cost: z.number("Color cost must be numeric").min(0, "Cost cannot be negative").max(100000).nullable().optional(),
});

const cellInputSchema = z.object({
  size: z.string().trim().min(1),
  color: z.string().trim().min(1),
  /** Dolar; bos ise beden/baz fiyat */
  price: usdPrice("Cell price").nullable().optional(),
  /** Dolar; bos ise beden/baz maliyet */
  cost: z.number("Cell cost must be numeric").min(0, "Cost cannot be negative").max(100000).nullable().optional(),
  /** false = bu kombinasyon sunulmaz; yoksa etkin */
  enabled: z.boolean().optional(),
});

const optionalPositive = z.number("Enter a number").positive("Must be positive").max(1_000_000).nullable().optional();

function hasDuplicates(values: string[]): boolean {
  return new Set(values.map((v) => v.trim().toLowerCase())).size !== values.length;
}

export const profileInputSchema = z
  .object({
    name: z.string().trim().min(1, "Profile name required").max(80, "Profile name cannot exceed 80 characters"),
    isActive: z.boolean().default(true),
    titleTemplate: z.string().trim().max(140).regex(/^(?!.*\{title\})[^\r\n]*$/i, "Use {sku} instead of {title}").optional(),
    description: z.string().trim().min(1, "Description is required").max(13000, "Description cannot exceed 13,000 characters"),
    price: usdPrice("Base price"),
    quantity: quantityNumber().default(QUANTITY_MAX),
    sizeName: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Size property name"))).default("Size"),
    sizes: z
      .array(sizeInputSchema)
      .max(MAX_SIZES, `En fazla ${MAX_SIZES} beden eklenebilir`)
      .refine((rows) => !hasDuplicates(rows.map((r) => r.value)), "Size names must be unique")
      .default([]),
    colorName: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Color property name"))).default("Color"),
    colors: z
      .array(colorInputSchema)
      .max(MAX_COLORS, `En fazla ${MAX_COLORS} renk eklenebilir`)
      .refine((rows) => !hasDuplicates(rows.map((r) => r.value)), "Color names must be unique")
      .default([]),
    taxonomyId: z.number().int().positive("Category ID must be a positive whole number").nullable().optional(),
    shippingProfileId: z.string().trim().min(1).nullable().optional(),
    returnPolicyId: z.string().trim().min(1).nullable().optional(),
    readinessStateId: z.string().trim().min(1).nullable().optional(),
    productionPartnerIds: z.array(z.string().trim().min(1)).max(20).default([]),
    materials: materialsSchema.default([]),
    whoMade: z.enum(WHO_MADE, "Invalid maker").default("i_did"),
    whenMade: z.enum(WHEN_MADE, "Invalid production date").default("made_to_order"),
    isDigital: z.boolean().default(false),
    isSupply: z.boolean().default(false),
    tags: tagsSchema.default([]),
    styles: stylesSchema.default([]),
    itemWeight: optionalPositive,
    itemLength: optionalPositive,
    itemWidth: optionalPositive,
    itemHeight: optionalPositive,
    itemWeightUnit: z.enum(WEIGHT_UNITS).nullable().optional(),
    itemDimensionsUnit: z.enum(DIMENSION_UNITS).nullable().optional(),
    shouldAutoRenew: z.boolean().default(true),
    isTaxable: z.boolean().default(true),
    attributes: z.array(attributeInputSchema).max(60, "Up to 60 category attributes").default([]),
    personalization: personalizationConfigSchema.default({
      enabled: false,
      required: false,
      instructions: "",
      charLimit: 256,
      questions: [],
    }),
    cells: z.array(cellInputSchema).max(MAX_PRODUCTS).default([]),
    /** Fiyat kipi; verilmezse (undefined) mevcut deger korunur, null = eski davranis */
    priceVaryOn: z.enum(PRICE_VARY_ON, "Invalid pricing mode").nullable().optional(),
    /**
     * GENEL varyasyonlar (dolar). Verilirse eski sizes/colors/cells/priceVaryOn alanlari YOK SAYILIR.
     * Verilmezse eski alanlar genel modele cevrilir (variations/legacy.ts).
     */
    variations: variationsInputSchema.optional(),
    baseCost: z.number("Base cost must be numeric").min(0, "Base cost cannot be negative").max(100000).nullable().optional(),
    buyerShipping: z
      .number("Shipping must be numeric")
      .min(0, "Shipping cannot be negative")
      .max(100000)
      .nullable()
      .optional(),
    notes: z.string().trim().max(2000, "Not en fazla 2000 karakter").nullable().optional(),
    /** Marka katalogu modeli; verilmezse (undefined) mevcut deger korunur, null = temizle */
    catalogStyle: z.string().trim().refine(isCatalogStyleKey, "Invalid catalog model").nullable().optional(),
  })
  .refine((p) => p.itemWeight == null || p.itemWeightUnit != null, {
    message: "Select a weight unit",
    path: ["itemWeightUnit"],
  })
  .refine(
    (p) => [p.itemLength, p.itemWidth, p.itemHeight].every((d) => d == null) || p.itemDimensionsUnit != null,
    { message: "Select a dimension unit", path: ["itemDimensionsUnit"] },
  )
  .refine((p) => p.sizes.length === 0 || p.colors.length === 0 || p.sizes.length * p.colors.length <= MAX_PRODUCTS, {
    message: `Size × color count cannot exceed ${MAX_PRODUCTS} (Etsy limit)`,
    path: ["colors"],
  })
  .refine(
    (p) => {
      if (p.sizes.length === 0 && p.colors.length === 0) return true;
      const sizes = p.sizes.length > 0 ? p.sizes.map((s) => s.value) : [""];
      const colors = p.colors.length > 0 ? p.colors.map((c) => c.value) : [""];
      const off = new Set(p.cells.filter((c) => c.enabled === false).map((c) => `${c.size}${c.color}`));
      return sizes.length * colors.length > [...off].filter((k) => {
        const [s, c] = k.split("");
        return sizes.includes(s) && colors.includes(c);
      }).length;
    },
    { message: "Enable at least one size and color combination", path: ["cells"] },
  );

/** Dolar cinsinden ham girdi (varsayilanlar uygulanmadan). */
export type ProfileInput = z.input<typeof profileInputSchema>;
export type ParsedProfileInput = z.output<typeof profileInputSchema>;
