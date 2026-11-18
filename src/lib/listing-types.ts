// Paylasilan tipler ve dogrulama semalari. Client ve server tarafinda kullanilir;
// "server-only" icermez.
//
// Para birimi: veritabaninda fiyatlar SENT (Int) olarak tutulur. Formlar ve
// listingInputSchema DOLAR (ondalikli sayi) kabul eder; donusum toCents/fromCents ile yapilir.
import { z } from "zod";
import { listingQuestionsSchema, type ListingQuestion } from "@/lib/personalization";
import {
  ALT_TEXT_MAX,
  IMAGES_MAX,
  MATERIALS_MAX,
  MAX_PRODUCTS,
  PRICE_MAX_USD,
  PRICE_MIN_USD,
  QUANTITY_MAX,
  QUANTITY_MIN,
  SKU_MAX,
  STYLES_MAX,
  STYLE_MAX,
  TAGS_MAX,
  TAG_MAX,
  usdToCents,
  validateAttributeValue,
  validateMaterial,
  validatePriceUsd,
  validateStyle,
  validateTag,
  validateTitle,
  validateVariationValue,
  VARIATION_OPTIONS_MAX,
} from "@/lib/etsy/limits";
import { refineWith } from "@/lib/etsy/zod";

export const LISTING_STATES = ["draft", "active", "inactive", "sold_out", "expired"] as const;
export type ListingState = (typeof LISTING_STATES)[number];

export const SYNC_STATUSES = ["local", "synced", "dirty", "error"] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

/** Profilden gelen degisikliklere karsi elle duzenlenerek kilitlenebilen gruplar. */
export const LOCK_GROUPS = ["pricing", "media"] as const;
export type LockGroup = (typeof LOCK_GROUPS)[number];

export const WHO_MADE = ["i_did", "someone_else", "collective"] as const;
export type WhoMade = (typeof WHO_MADE)[number];

// Etsy "when_made" degerleri (Etsy'nin guncel listesi; 2000_2009 ve before_2000 kaldirildi)
export const WHEN_MADE = [
  "made_to_order",
  "2020_2026",
  "2010_2019",
  "2007_2009",
  "before_2007",
  "2000_2006",
  "1990s",
  "1980s",
  "1970s",
  "1960s",
  "1950s",
  "1940s",
  "1930s",
  "1920s",
  "1910s",
  "1900s",
  "1800s",
  "1700s",
  "before_1700",
] as const;
export type WhenMade = (typeof WHEN_MADE)[number];

export const WEIGHT_UNITS = ["oz", "lb", "g", "kg"] as const;
export type WeightUnit = (typeof WEIGHT_UNITS)[number];
export const DIMENSION_UNITS = ["in", "ft", "mm", "cm", "m", "yd", "inches"] as const;
export type DimensionUnit = (typeof DIMENSION_UNITS)[number];

// Sinirlarin tek kaynagi: src/lib/etsy/limits.ts (burada eski adlarla yeniden disa aktarilir).
export const MAX_STYLES = STYLES_MAX;
export const MAX_STYLE_LENGTH = STYLE_MAX;
export const MAX_TAGS = TAGS_MAX;
export const MAX_TAG_LENGTH = TAG_MAX;
export const MAX_MATERIALS = MATERIALS_MAX;

export const DEFAULT_WHO_MADE: WhoMade = "someone_else";
export const DEFAULT_WHEN_MADE: WhenMade = "made_to_order";
export const DEFAULT_LISTING_STATE: ListingState = "draft";
export const DEFAULT_SYNC_STATUS: SyncStatus = "local";
export const DEFAULT_CURRENCY = "USD";

// --- JSON ve para yardimcilari ----------------------------------------------

/** JSON dizi string'ini guvenli sekilde string[]'e cevirir. Hatali ise [] doner. */
export function parseJsonArray(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

/** Dolar -> sent. Ondalik hatalarini onlemek icin yuvarlanir. */
export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

/** Sent -> dolar. */
export function fromCents(cents: number): number {
  return cents / 100;
}

/** Kategori ozelligi (Etsy listing property) degeri; Beden/Renk burada degil, varyasyondur. */
export type ListingAttribute = {
  propertyId: number;
  name: string;
  valueIds: number[];
  values: string[];
  scaleId: number | null;
};

/** Beden x renk fiyati. keys: varyasyon gruplarinin sirasiyla degerler (1. grup = beden). */
export type PriceMatrixEntry = { keys: string[]; priceCents: number };

export function priceMatrixKey(keys: readonly string[]): string {
  return keys.join("\u0001");
}

function parseJsonObjects(value: string | null | undefined): Record<string, unknown>[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));
  } catch {
    return [];
  }
}

export function parseAttributes(value: string | null | undefined): ListingAttribute[] {
  const out: ListingAttribute[] = [];
  for (const o of parseJsonObjects(value)) {
    if (typeof o.propertyId !== "number" || !Number.isInteger(o.propertyId) || o.propertyId <= 0) continue;
    out.push({
      propertyId: o.propertyId,
      name: typeof o.name === "string" ? o.name : "",
      valueIds: Array.isArray(o.valueIds) ? o.valueIds.filter((n): n is number => typeof n === "number") : [],
      values: Array.isArray(o.values) ? o.values.filter((n): n is string => typeof n === "string") : [],
      scaleId: typeof o.scaleId === "number" ? o.scaleId : null,
    });
  }
  return out;
}

export function parsePriceMatrix(value: string | null | undefined): PriceMatrixEntry[] {
  const out: PriceMatrixEntry[] = [];
  for (const o of parseJsonObjects(value)) {
    if (!Array.isArray(o.keys) || !o.keys.every((k) => typeof k === "string")) continue;
    if (typeof o.priceCents !== "number" || !Number.isFinite(o.priceCents) || o.priceCents <= 0) continue;
    out.push({ keys: o.keys as string[], priceCents: Math.round(o.priceCents) });
  }
  return out;
}

// --- DTO tipleri -------------------------------------------------------------

export type ListingImageDTO = {
  id: string;
  url: string;
  etsyImageId: string | null;
  rank: number;
  altText: string | null;
  /** Drive dosyasi (mockup uretimi / profilin sabit fotografi); null = harici adres */
  driveFileId: string | null;
  /** url | mockup | fixed */
  source: string;
};

export type ListingVariationDTO = {
  id: string;
  propertyName: string;
  value: string;
  /** Sent cinsinden; null ise ilan fiyati gecerlidir. */
  price: number | null;
  quantity: number | null;
  sku: string | null;
  isEnabled: boolean;
};

/** app = uygulamada olusturuldu; imported = magazadan iceri aktarildi (Etsy'ye karsi kalici salt okunur) */
export const LISTING_ORIGINS = ["app", "imported"] as const;
export type ListingOrigin = (typeof LISTING_ORIGINS)[number];
export const LISTING_ORIGIN_LABELS: Record<ListingOrigin, string> = { app: "Uygulama", imported: "İçe aktarılan" };

export type ListingDTO = {
  id: string;
  etsyListingId: string | null;
  origin: ListingOrigin;
  title: string;
  description: string;
  /** Sent cinsinden */
  price: number;
  currencyCode: string;
  quantity: number;
  sku: string | null;
  tags: string[];
  materials: string[];
  taxonomyId: number | null;
  whoMade: WhoMade;
  whenMade: WhenMade;
  isSupply: boolean;
  isDigital: boolean;
  productionPartnerIds: string[];
  shippingProfileId: string | null;
  returnPolicyId: string | null;
  readinessStateId: string | null;
  /** Etsy stili kisisellestirme sorulari; bos = kisisellestirme yok */
  personalization: ListingQuestion[];
  styles: string[];
  itemWeight: number | null;
  itemLength: number | null;
  itemWidth: number | null;
  itemHeight: number | null;
  itemWeightUnit: WeightUnit | null;
  itemDimensionsUnit: DimensionUnit | null;
  /** null = Etsy varsayilani */
  shouldAutoRenew: boolean | null;
  isTaxable: boolean | null;
  attributes: ListingAttribute[];
  /** Beden x renk fiyatlari; bos ise varyasyon/ilan fiyatlari kullanilir */
  priceMatrix: PriceMatrixEntry[];
  profileId: string | null;
  sectionId: string | null;
  skuId: string | null;
  state: ListingState;
  /** Profil videosunun Drive dosyasi */
  videoDriveFileId: string | null;
  /** Elle duzenlendigi icin profil degisikliklerinden korunan gruplar */
  lockedGroups: LockGroup[];
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  images: ListingImageDTO[];
  variations: ListingVariationDTO[];
};

/** Liste gorunumu: gorseller yerine sayi ve ilk gorsel. */
export type ListingListItemDTO = Omit<ListingDTO, "images" | "variations"> & {
  imageCount: number;
  variationCount: number;
  firstImageUrl: string | null;
};


// --- Zod semalari ------------------------------------------------------------

const tagSchema = z.string().trim().toLowerCase().superRefine(refineWith(validateTag));

export const tagsSchema = z
  .array(tagSchema)
  .max(MAX_TAGS, `En fazla ${MAX_TAGS} etiket eklenebilir`)
  .refine((tags) => new Set(tags).size === tags.length, "Etiketler benzersiz olmalı");

export const materialsSchema = z
  .array(z.string().trim().superRefine(refineWith(validateMaterial)))
  .max(MAX_MATERIALS, `En fazla ${MAX_MATERIALS} malzeme eklenebilir`);

/** Dolar cinsinden Etsy fiyat araligi (0.20 - 50,000). */
export function usdPrice(label: string) {
  return z.number(`${label} geçerli bir sayı olmalı`).superRefine(refineWith((v: number) => validatePriceUsd(v, label)));
}

/** Etsy adet araligi (1 - 999). */
export function quantityNumber() {
  return z
    .number()
    .int("Adet tam sayı olmalı")
    .min(QUANTITY_MIN, `Adet ${QUANTITY_MIN} ile ${QUANTITY_MAX} arasında olmalı`)
    .max(QUANTITY_MAX, `Adet ${QUANTITY_MIN} ile ${QUANTITY_MAX} arasında olmalı`);
}

export const listingVariationInputSchema = z.object({
  propertyName: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Varyasyon adı"))),
  value: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v))),
  /** Dolar cinsinden; null/undefined ise ilan fiyati kullanilir */
  price: usdPrice("Varyasyon fiyatı").nullable().optional(),
  quantity: quantityNumber().nullable().optional(),
  sku: z.string().trim().max(SKU_MAX, `SKU en fazla ${SKU_MAX} karakter olabilir`).nullable().optional(),
  isEnabled: z.boolean().optional(),
});

export const attributeInputSchema = z.object({
  propertyId: z.number().int().positive(),
  name: z.string().trim().max(120).default(""),
  valueIds: z.array(z.number().int().positive()).max(50).default([]),
  values: z
    .array(z.string().trim().min(1).max(120).superRefine(refineWith(validateAttributeValue)))
    .max(50)
    .default([]),
  scaleId: z.number().int().positive().nullable().default(null),
});

export const priceMatrixInputSchema = z
  .array(
    z.object({
      keys: z.array(z.string().trim().superRefine(refineWith((v) => validateVariationValue(v)))).min(1).max(2),
      /** Sent */
      priceCents: z
        .number()
        .int()
        .min(usdToCents(PRICE_MIN_USD), `Fiyat en az $${PRICE_MIN_USD.toFixed(2)} olmalı (Etsy)`)
        .max(usdToCents(PRICE_MAX_USD), `Fiyat en fazla $${PRICE_MAX_USD.toLocaleString("en-US")} olabilir (Etsy)`),
    }),
  )
  .max(MAX_PRODUCTS, `En fazla ${MAX_PRODUCTS} beden × renk fiyatı olabilir`);

export const stylesSchema = z
  .array(z.string().trim().superRefine(refineWith(validateStyle)))
  .max(MAX_STYLES, `En fazla ${MAX_STYLES} stil eklenebilir`);

const positiveNumber = z.number().positive().max(1_000_000);

/** Drive'a bagli ilan gorselinin dahili kucuk resim adresi. */
export const LISTING_IMAGE_THUMB_PREFIX = "/api/drive/thumbnail/listing-image/";
export const listingImageThumbUrl = (id: string): string => LISTING_IMAGE_THUMB_PREFIX + encodeURIComponent(id);
export const isListingImageThumbUrl = (v: string): boolean =>
  v.startsWith(LISTING_IMAGE_THUMB_PREFIX) && /^[A-Za-z0-9_-]{1,64}$/.test(v.slice(LISTING_IMAGE_THUMB_PREFIX.length));
/** Etsy ilan basina en fazla 20 gorsel kabul eder. */
export const MAX_LISTING_IMAGE_COUNT = IMAGES_MAX;

export const listingImageInputSchema = z.object({
  url: z.string().refine((v) => isListingImageThumbUrl(v) || z.url().safeParse(v).success, { message: "Geçersiz URL" }),
  altText: z.string().trim().max(ALT_TEXT_MAX, `Alt metin en fazla ${ALT_TEXT_MAX} karakter olabilir`).nullable().optional(),
  rank: z.number().int().min(1).optional(),
});

/**
 * Ilan girdisi. Alanlarin cogu istege baglidir; varsayilanlar repository katmaninda uygulanir.
 * Fiyat DOLAR cinsindendir.
 */
export const listingInputSchema = z.object({
  // etsyListingId BILEREK yok: Etsy kimligi yalnizca sunucuda, Etsy'de ilan olusturulurken yazilir
  // (recordEtsyListingCreated). Istemciden gelen etsyListingId zod tarafindan sessizce atilir.
  title: z.string().trim().superRefine(refineWith(validateTitle)),
  description: z.string().trim().min(1, "Açıklama gerekli").max(13000),
  price: usdPrice("Fiyat"),
  currencyCode: z.string().trim().length(3).optional(),
  quantity: quantityNumber().optional(),
  sku: z.string().trim().max(SKU_MAX, `SKU en fazla ${SKU_MAX} karakter olabilir`).nullable().optional(),
  tags: tagsSchema.optional(),
  materials: materialsSchema.optional(),
  taxonomyId: z.number().int().positive().nullable().optional(),
  whoMade: z.enum(WHO_MADE).optional(),
  whenMade: z.enum(WHEN_MADE).optional(),
  isSupply: z.boolean().optional(),
  isDigital: z.boolean().optional(),
  productionPartnerIds: z.array(z.string().trim().min(1)).max(20).optional(),
  shippingProfileId: z.string().trim().min(1).nullable().optional(),
  returnPolicyId: z.string().trim().min(1).nullable().optional(),
  readinessStateId: z.string().trim().min(1).nullable().optional(),
  personalization: listingQuestionsSchema.optional(),
  styles: stylesSchema.optional(),
  itemWeight: positiveNumber.nullable().optional(),
  itemLength: positiveNumber.nullable().optional(),
  itemWidth: positiveNumber.nullable().optional(),
  itemHeight: positiveNumber.nullable().optional(),
  itemWeightUnit: z.enum(WEIGHT_UNITS).nullable().optional(),
  itemDimensionsUnit: z.enum(DIMENSION_UNITS).nullable().optional(),
  shouldAutoRenew: z.boolean().nullable().optional(),
  isTaxable: z.boolean().nullable().optional(),
  attributes: z.array(attributeInputSchema).max(60).optional(),
  priceMatrix: priceMatrixInputSchema.optional(),
  profileId: z.string().trim().min(1).nullable().optional(),
  sectionId: z.string().trim().min(1).nullable().optional(),
  skuId: z.string().trim().min(1).nullable().optional(),
  state: z.enum(LISTING_STATES).optional(),
  variations: z
    .array(listingVariationInputSchema)
    .max(VARIATION_OPTIONS_MAX * 2, `En fazla ${VARIATION_OPTIONS_MAX * 2} varyasyon satırı olabilir`)
    .refine(
      (rows) => new Set(rows.map((r) => r.propertyName)).size <= 2,
      "En fazla 2 varyasyon özelliği (ör. Beden, Renk) kullanılabilir",
    )
    .refine((rows) => {
      const counts = new Map<string, number>();
      for (const r of rows) counts.set(r.propertyName, (counts.get(r.propertyName) ?? 0) + 1);
      return [...counts.values()].every((n) => n <= VARIATION_OPTIONS_MAX);
    }, `Bir varyasyonda en fazla ${VARIATION_OPTIONS_MAX} seçenek olabilir`)
    .refine((rows) => {
      const counts = new Map<string, number>();
      for (const r of rows) counts.set(r.propertyName, (counts.get(r.propertyName) ?? 0) + 1);
      const sizes = [...counts.values()];
      return sizes.reduce((a, n) => a * n, 1) <= MAX_PRODUCTS;
    }, `Toplam ürün sayısı en fazla ${MAX_PRODUCTS} olabilir`)
    .optional(),
  images: z.array(listingImageInputSchema).max(MAX_LISTING_IMAGE_COUNT).optional(),
});
export type ListingInput = z.input<typeof listingInputSchema>;

