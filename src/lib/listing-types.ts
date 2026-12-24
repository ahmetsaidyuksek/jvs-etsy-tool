// Paylasilan tipler ve dogrulama semalari. Client ve server tarafinda kullanilir;
// "server-only" icermez.
//
// Para birimi: veritabaninda fiyatlar SENT (Int) olarak tutulur. Formlar ve
// listingInputSchema DOLAR (ondalikli sayi) kabul eder; donusum toCents/fromCents ile yapilir.
import { z } from "zod";
import { inferPriceMode } from "@/lib/variations/combos";
import { priceModeToVaryOn } from "@/lib/variations/alias";
import { listingQuestionsSchema, type ListingQuestion } from "@/lib/personalization";
import {
  ALT_TEXT_MAX,
  IMAGES_MAX,
  MATERIALS_MAX,
  MAX_PRODUCTS,
  MAX_PRODUCTS_THREE_VARIATIONS,
  MAX_VARIATION_PROPERTIES,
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

/** Fiyat neye gore degisir (Etsy: "Prices vary for each ..."). Maliyet de ayni kipi izler. */
// Eski adlar genel modelin takma adlaridir (bkz. variations/combos.ts): size = variation:0 (1. varyasyon), color = variation:1,
// both = all. "variation:2" yalnizca 3. varyasyona gore fiyat icindir (eski adla ifade edilemez).
export const PRICE_VARY_ON = ["none", "size", "color", "both", "variation:2"] as const;
export type PriceVaryOn = (typeof PRICE_VARY_ON)[number];
export const PRICE_VARY_LABELS: Record<PriceVaryOn, string> = {
  none: "No change",
  size: "By size",
  color: "By color",
  both: "By size and color",
  "variation:2": "By third variation",
};

/** Veritabani degeri -> kip; gecersiz/bos ise null (= mevcut fiyatlardan cikar). */
export function parsePriceVaryOn(value: unknown): PriceVaryOn | null {
  return typeof value === "string" && (PRICE_VARY_ON as readonly string[]).includes(value) ? (value as PriceVaryOn) : null;
}

/**
 * Beden x renk fiyatlarindan kip cikarir: hepsi esit -> none; fiyat yalnizca bedene bagli -> size;
 * yalnizca renge bagli -> color; aksi halde both. Bos liste -> none.
 */
export function inferPriceVaryOnFromGrid(rows: readonly { size: string; color: string; price: number }[]): PriceVaryOn {
  if (rows.length === 0) return "none";
  if (rows.every((r) => r.price === rows[0].price)) return "none";
  const bySize = new Map<string, number>();
  const byColor = new Map<string, number>();
  let sizeOnly = true;
  let colorOnly = true;
  for (const r of rows) {
    if ((bySize.get(r.size) ?? r.price) !== r.price) sizeOnly = false;
    bySize.set(r.size, r.price);
    if ((byColor.get(r.color) ?? r.price) !== r.price) colorOnly = false;
    byColor.set(r.color, r.price);
  }
  return sizeOnly ? "size" : colorOnly ? "color" : "both";
}

/** Beden x renk fiyati. keys: varyasyon gruplarinin sirasiyla degerler (1. grup = beden). enabled:false = kombinasyon sunulmaz (yoksa etkin). */
export type PriceMatrixEntry = { keys: string[]; priceCents: number; enabled?: boolean };

export function priceMatrixKey(keys: readonly string[]): string {
  return keys.join("\u0001");
}

/** Kaydederken: enabled anahtari yalnizca false iken yazilir (JSON temiz kalir). */
export function normalizePriceMatrix(entries: readonly PriceMatrixEntry[]): PriceMatrixEntry[] {
  return entries.map((e) => (e.enabled === false ? { keys: e.keys, priceCents: e.priceCents, enabled: false } : { keys: e.keys, priceCents: e.priceCents }));
}

/**
 * Ilanin fiyat matrisinden kip cikarir (priceVaryOn null ise kullanilir). Devre disi kombinasyonlar sayilmaz.
 * Tek anahtarli matriste (tek ozellik) o ozellik `singleAxis` ile belirtilen eksen sayilir (varsayilan beden).
 */
export function inferListingPriceVaryOn(
  entries: readonly PriceMatrixEntry[],
  singleAxis: "size" | "color" = "size",
): PriceVaryOn {
  const rows = entries
    .filter((e) => e.enabled !== false)
    .map((e) => ({
      keys: e.keys.length === 1 && singleAxis === "color" ? ["", e.keys[0]] : e.keys,
      price: e.priceCents,
    }));
  return priceModeToVaryOn(inferPriceMode(rows)) ?? "none";
}

export const NO_ENABLED_COMBINATION_MESSAGE = "Enable at least one size and color combination.";

/** Kullaniciya gosterilebilecek dogrulama hatasi (Turkce). */
export class ListingValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ListingValidationError";
  }
}

/** Varyasyon kombinasyonlarindan kaci etkin (deger isEnabled ve matris enabled !== false). Varyasyonsuz ilan = 1. */
export function countEnabledCombos(
  variations: readonly { propertyName: string; value: string; isEnabled?: boolean }[],
  matrix: readonly PriceMatrixEntry[],
): number {
  const groups = new Map<string, { value: string; isEnabled?: boolean }[]>();
  for (const v of variations) groups.set(v.propertyName, [...(groups.get(v.propertyName) ?? []), v]);
  if (groups.size === 0) return 1;
  const disabled = new Set(matrix.filter((m) => m.enabled === false).map((m) => priceMatrixKey(m.keys)));
  let combos: { keys: string[]; ok: boolean }[] = [{ keys: [], ok: true }];
  for (const values of groups.values()) {
    combos = combos.flatMap((c) => values.map((v) => ({ keys: [...c.keys, v.value], ok: c.ok && v.isEnabled !== false })));
  }
  return combos.filter((c) => c.ok && !disabled.has(priceMatrixKey(c.keys))).length;
}

/** Varyasyon varsa en az bir kombinasyon etkin olmali; degilse ListingValidationError. */
export function assertAtLeastOneEnabled(
  variations: readonly { propertyName: string; value: string; isEnabled?: boolean }[],
  matrix: readonly PriceMatrixEntry[],
): void {
  if (variations.length > 0 && countEnabledCombos(variations, matrix) === 0) {
    throw new ListingValidationError(NO_ENABLED_COMBINATION_MESSAGE);
  }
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
    const entry: PriceMatrixEntry = { keys: o.keys as string[], priceCents: Math.round(o.priceCents) };
    if (o.enabled === false) entry.enabled = false;
    out.push(entry);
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
  /** Mockup gorselinin ait oldugu renk (Etsy varyasyon gorselleri icin); null = renk yok */
  colorValue: string | null;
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
export const LISTING_ORIGIN_LABELS: Record<ListingOrigin, string> = { app: "App", imported: "Imported" };

export type ListingDTO = {
  id: string;
  etsyListingId: string | null;
  /** Etsy Ads takibi (yalnizca yerel) */
  adsEnabled: boolean;
  /** Senkronda Etsy'de bulunamadigi an; null = sorun yok */
  etsyMissingAt: Date | null;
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
  /** Fiyat neye gore degisir; null = fiyat matrisinden cikar (eski ilanlar) */
  priceVaryOn: PriceVaryOn | null;
  profileId: string | null;
  etsySectionOverride?: string | null;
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
  .refine((tags) => new Set(tags).size === tags.length, "Tags must be unique");

export const materialsSchema = z
  .array(z.string().trim().superRefine(refineWith(validateMaterial)))
  .max(MAX_MATERIALS, `En fazla ${MAX_MATERIALS} malzeme eklenebilir`);

/** Dolar cinsinden Etsy fiyat araligi (0.20 - 50,000). */
export function usdPrice(label: string) {
  return z.number(`${label} must be a valid number`).superRefine(refineWith((v: number) => validatePriceUsd(v, label)));
}

/** Etsy adet araligi (1 - 999). */
export function quantityNumber() {
  return z
    .number()
    .int("Quantity must be an integer")
    .min(QUANTITY_MIN, `Quantity must be between ${QUANTITY_MIN} and ${QUANTITY_MAX}`)
    .max(QUANTITY_MAX, `Quantity must be between ${QUANTITY_MIN} and ${QUANTITY_MAX}`);
}

export const listingVariationInputSchema = z.object({
  propertyName: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v, "Variation name"))),
  value: z.string().trim().superRefine(refineWith((v) => validateVariationValue(v))),
  /** Dolar cinsinden; null/undefined ise ilan fiyati kullanilir */
  price: usdPrice("Variation price").nullable().optional(),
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
      keys: z.array(z.string().trim().superRefine(refineWith((v) => validateVariationValue(v)))).min(1).max(3),
      /** Sent */
      priceCents: z
        .number()
        .int()
        .min(usdToCents(PRICE_MIN_USD), `Etsy requires a minimum price of $${PRICE_MIN_USD.toFixed(2)}`)
        .max(usdToCents(PRICE_MAX_USD), `Fiyat en fazla $${PRICE_MAX_USD.toLocaleString("en-US")} olabilir (Etsy)`),
      /** false = bu kombinasyon sunulmaz; yoksa etkin */
      enabled: z.boolean().optional(),
    }),
  )
  .max(MAX_PRODUCTS_THREE_VARIATIONS, `Up to ${MAX_PRODUCTS_THREE_VARIATIONS} combination prices allowed`);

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
  url: z.string().refine((v) => isListingImageThumbUrl(v) || z.url().safeParse(v).success, { message: "Invalid URL" }),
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
  description: z.string().trim().min(1, "Description is required").max(13000),
  price: usdPrice("Price"),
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
  priceVaryOn: z.enum(PRICE_VARY_ON, "Invalid pricing mode").nullable().optional(),
  profileId: z.string().trim().min(1).nullable().optional(),
  etsySectionOverride: z.string().regex(/^[1-9][0-9]{0,18}$/).nullable().optional(),
  sectionId: z.string().trim().min(1).nullable().optional(),
  skuId: z.string().trim().min(1).nullable().optional(),
  state: z.enum(LISTING_STATES).optional(),
  variations: z
    .array(listingVariationInputSchema)
    .max(VARIATION_OPTIONS_MAX * 2, `Up to ${VARIATION_OPTIONS_MAX * 2} variation rows allowed`)
    .refine(
      (rows) => new Set(rows.map((r) => r.propertyName)).size <= MAX_VARIATION_PROPERTIES,
      `Use up to ${MAX_VARIATION_PROPERTIES} variation properties (e.g. size, color, style)`,
    )
    .refine((rows) => {
      const counts = new Map<string, number>();
      for (const r of rows) counts.set(r.propertyName, (counts.get(r.propertyName) ?? 0) + 1);
      return [...counts.values()].every((n) => n <= VARIATION_OPTIONS_MAX);
    }, `Up to ${VARIATION_OPTIONS_MAX} options per variation`)
    .refine((rows) => {
      const counts = new Map<string, number>();
      for (const r of rows) counts.set(r.propertyName, (counts.get(r.propertyName) ?? 0) + 1);
      const sizes = [...counts.values()];
      // 3 varyasyonda 2500'e kadar (kesin sinir fiyat kipine gore: variations/limits.ts); en fazla 2 varyasyonda 400.
      return sizes.reduce((a, n) => a * n, 1) <= (sizes.length >= 3 ? MAX_PRODUCTS_THREE_VARIATIONS : MAX_PRODUCTS);
    }, `Up to ${MAX_PRODUCTS} products (${MAX_PRODUCTS_THREE_VARIATIONS} with three variations)`)
    .optional(),
  images: z.array(listingImageInputSchema).max(MAX_LISTING_IMAGE_COUNT).optional(),
});
export type ListingInput = z.input<typeof listingInputSchema>;

