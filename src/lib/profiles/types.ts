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
import { groupOf } from "@/lib/variations/model";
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

/** Beden grubu: "Short Sleeve / S" -> "Short Sleeve". " / " yoksa grup yok (null). */
export function sizeGroupOf(value: string): string | null {
  return groupOf(value);
}

/** Beden grubu fiyati/maliyeti (null = baz). Gruptaki bedenin kendi degeri yoksa kullanilir. */
export type SizeGroupPrice = { group: string; priceCents: number | null; costCents: number | null };

/** Bedenlerdeki benzersiz gruplar (ilk gorunme sirasiyla). */
export function listSizeGroups(sizes: readonly { value: string }[]): string[] {
  const out: string[] = [];
  for (const s of sizes) {
    const g = sizeGroupOf(s.value);
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}

export type ProfileDTO = {
  id: string;
  name: string;
  isActive: boolean;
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
  sizeGroupPrices: SizeGroupPrice[];
  /**
   * GENEL varyasyon modeli (1-3 varyasyon) — gercek kaynak. Yukaridaki sizes/colors/cellOverrides/priceVaryOn/sizeGroupPrices
   * bunun eski iki eksenli GORUNUMUDUR (variations/legacy.ts); 3. varyasyon bu gorunume sigmaz.
   */
  variationModel: VariationModel;
  baseCostCents: number | null;
  buyerShippingCents: number | null;
  notes: string | null;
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

/** Beden grubu fiyatlarini okur; fiyati ve maliyeti bos satirlar ile ayni grubun tekrarlari atilir. */
export function parseSizeGroupPrices(json: string | null | undefined): SizeGroupPrice[] {
  const out: SizeGroupPrice[] = [];
  for (const item of parseArray(json)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    if (typeof o.group !== "string" || !o.group.trim()) continue;
    const group = o.group.trim();
    if (out.some((g) => g.group === group)) continue;
    const price = centsOrNull(o.priceCents);
    const cost = centsOrNull(o.costCents);
    if (price == null && cost == null) continue;
    out.push({ group, priceCents: price != null && price > 0 ? price : null, costCents: cost });
  }
  return out;
}

/** Yalnizca bedenlerde gercekten var olan gruplarin fiyatlarini tutar (silinen/yeniden adlandirilan bedenler icin). */
export function sanitizeSizeGroupPrices(
  groups: readonly SizeGroupPrice[],
  sizes: readonly { value: string }[],
): SizeGroupPrice[] {
  const present = new Set(listSizeGroups(sizes));
  return parseSizeGroupPrices(JSON.stringify(groups)).filter((g) => present.has(g.group));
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
  value: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Beden adı"))),
  /** Dolar; bos ise baz fiyat */
  price: usdPrice("Beden fiyatı").nullable().optional(),
  /** Dolar; bos ise baz maliyet */
  cost: z.number("Beden maliyeti sayı olmalı").min(0, "Maliyet negatif olamaz").max(100000).nullable().optional(),
});

const colorInputSchema = z.object({
  value: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Renk adı"))),
  shade: z.enum(SHADES, "Ton açık veya koyu olmalı"),
  /** Dolar; renge gore fiyat kipinde. Bos ise baz fiyat */
  price: usdPrice("Renk fiyatı").nullable().optional(),
  /** Dolar; renge gore fiyat kipinde. Bos ise baz maliyet */
  cost: z.number("Renk maliyeti sayı olmalı").min(0, "Maliyet negatif olamaz").max(100000).nullable().optional(),
});

const sizeGroupInputSchema = z.object({
  group: z.string().trim().min(1),
  /** Dolar; bos ise baz fiyat */
  price: usdPrice("Grup fiyatı").nullable().optional(),
  /** Dolar; bos ise baz maliyet */
  cost: z.number("Grup maliyeti sayı olmalı").min(0, "Maliyet negatif olamaz").max(100000).nullable().optional(),
});

const cellInputSchema = z.object({
  size: z.string().trim().min(1),
  color: z.string().trim().min(1),
  /** Dolar; bos ise beden/baz fiyat */
  price: usdPrice("Hücre fiyatı").nullable().optional(),
  /** Dolar; bos ise beden/baz maliyet */
  cost: z.number("Hücre maliyeti sayı olmalı").min(0, "Maliyet negatif olamaz").max(100000).nullable().optional(),
  /** false = bu kombinasyon sunulmaz; yoksa etkin */
  enabled: z.boolean().optional(),
});

const optionalPositive = z.number("Sayı olmalı").positive("Sıfırdan büyük olmalı").max(1_000_000).nullable().optional();

function hasDuplicates(values: string[]): boolean {
  return new Set(values.map((v) => v.trim().toLowerCase())).size !== values.length;
}

export const profileInputSchema = z
  .object({
    name: z.string().trim().min(1, "Profil adı gerekli").max(80, "Profil adı en fazla 80 karakter"),
    isActive: z.boolean().default(true),
    description: z.string().trim().min(1, "Açıklama gerekli").max(13000, "Açıklama en fazla 13000 karakter"),
    price: usdPrice("Baz fiyat"),
    quantity: quantityNumber().default(QUANTITY_MAX),
    sizeName: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Beden özelliği adı"))).default("Size"),
    sizes: z
      .array(sizeInputSchema)
      .max(MAX_SIZES, `En fazla ${MAX_SIZES} beden eklenebilir`)
      .refine((rows) => !hasDuplicates(rows.map((r) => r.value)), "Beden adları benzersiz olmalı")
      .default([]),
    colorName: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Renk özelliği adı"))).default("Color"),
    colors: z
      .array(colorInputSchema)
      .max(MAX_COLORS, `En fazla ${MAX_COLORS} renk eklenebilir`)
      .refine((rows) => !hasDuplicates(rows.map((r) => r.value)), "Renk adları benzersiz olmalı")
      .default([]),
    taxonomyId: z.number().int().positive("Kategori ID pozitif tam sayı olmalı").nullable().optional(),
    shippingProfileId: z.string().trim().min(1).nullable().optional(),
    returnPolicyId: z.string().trim().min(1).nullable().optional(),
    readinessStateId: z.string().trim().min(1).nullable().optional(),
    productionPartnerIds: z.array(z.string().trim().min(1)).max(20).default([]),
    materials: materialsSchema.default([]),
    whoMade: z.enum(WHO_MADE, "Geçersiz 'kim yaptı' değeri").default("i_did"),
    whenMade: z.enum(WHEN_MADE, "Geçersiz 'ne zaman yapıldı' değeri").default("made_to_order"),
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
    attributes: z.array(attributeInputSchema).max(60, "En fazla 60 kategori özelliği").default([]),
    personalization: personalizationConfigSchema.default({
      enabled: false,
      required: false,
      instructions: "",
      charLimit: 256,
      questions: [],
    }),
    cells: z.array(cellInputSchema).max(MAX_PRODUCTS).default([]),
    /** Fiyat kipi; verilmezse (undefined) mevcut deger korunur, null = eski davranis */
    priceVaryOn: z.enum(PRICE_VARY_ON, "Geçersiz fiyat kipi").nullable().optional(),
    /** Beden grubu fiyatlari; verilmezse (undefined) mevcut deger korunur */
    sizeGroups: z.array(sizeGroupInputSchema).max(MAX_SIZES).optional(),
    /**
     * GENEL varyasyonlar (dolar). Verilirse eski sizes/colors/cells/priceVaryOn/sizeGroups alanlari YOK SAYILIR.
     * Verilmezse eski alanlar genel modele cevrilir (variations/legacy.ts).
     */
    variations: variationsInputSchema.optional(),
    baseCost: z.number("Baz maliyet sayı olmalı").min(0, "Baz maliyet negatif olamaz").max(100000).nullable().optional(),
    buyerShipping: z
      .number("Kargo ücreti sayı olmalı")
      .min(0, "Kargo ücreti negatif olamaz")
      .max(100000)
      .nullable()
      .optional(),
    notes: z.string().trim().max(2000, "Not en fazla 2000 karakter").nullable().optional(),
  })
  .refine((p) => p.itemWeight == null || p.itemWeightUnit != null, {
    message: "Ağırlık için birim seçin",
    path: ["itemWeightUnit"],
  })
  .refine(
    (p) => [p.itemLength, p.itemWidth, p.itemHeight].every((d) => d == null) || p.itemDimensionsUnit != null,
    { message: "Boyutlar için birim seçin", path: ["itemDimensionsUnit"] },
  )
  .refine((p) => p.sizes.length === 0 || p.colors.length === 0 || p.sizes.length * p.colors.length <= MAX_PRODUCTS, {
    message: `Beden × renk sayısı en fazla ${MAX_PRODUCTS} olabilir (Etsy sınırı)`,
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
    { message: "En az bir beden/renk kombinasyonu etkin olmalı", path: ["cells"] },
  );

/** Dolar cinsinden ham girdi (varsayilanlar uygulanmadan). */
export type ProfileInput = z.input<typeof profileInputSchema>;
export type ParsedProfileInput = z.output<typeof profileInputSchema>;
