// Paylasilan tipler ve dogrulama semalari. Client ve server tarafinda kullanilir;
// "server-only" icermez.
//
// Para birimi: veritabaninda fiyatlar SENT (Int) olarak tutulur. Formlar ve
// listingInputSchema DOLAR (ondalikli sayi) kabul eder; donusum toCents/fromCents ile yapilir.
import { z } from "zod";

export const LISTING_STATES = ["draft", "active", "inactive", "sold_out", "expired"] as const;
export type ListingState = (typeof LISTING_STATES)[number];

export const SYNC_STATUSES = ["local", "synced", "dirty", "error"] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const WHO_MADE = ["i_did", "someone_else", "collective"] as const;
export type WhoMade = (typeof WHO_MADE)[number];

// Etsy "when_made" degerleri
export const WHEN_MADE = [
  "made_to_order",
  "2020_2026",
  "2010_2019",
  "2000_2009",
  "before_2000",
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

export const MAX_TAGS = 13;
export const MAX_TAG_LENGTH = 20;
export const MAX_MATERIALS = 13;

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

// --- DTO tipleri -------------------------------------------------------------

export type ListingImageDTO = {
  id: string;
  url: string;
  etsyImageId: string | null;
  rank: number;
  altText: string | null;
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

export type ListingDTO = {
  id: string;
  etsyListingId: string | null;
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
  profileId: string | null;
  nicheId: string | null;
  designId: string | null;
  state: ListingState;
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

const tagSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Etiket boş olamaz")
  .max(MAX_TAG_LENGTH, `Etiket en fazla ${MAX_TAG_LENGTH} karakter olabilir`);

export const tagsSchema = z
  .array(tagSchema)
  .max(MAX_TAGS, `En fazla ${MAX_TAGS} etiket eklenebilir`)
  .refine((tags) => new Set(tags).size === tags.length, "Etiketler benzersiz olmalı");

export const materialsSchema = z
  .array(z.string().trim().min(1).max(45))
  .max(MAX_MATERIALS, `En fazla ${MAX_MATERIALS} malzeme eklenebilir`);

export const listingVariationInputSchema = z.object({
  propertyName: z.string().trim().min(1).max(40),
  value: z.string().trim().min(1).max(100),
  /** Dolar cinsinden; null/undefined ise ilan fiyati kullanilir */
  price: z.number().positive().max(100000).nullable().optional(),
  quantity: z.number().int().min(0).max(999).nullable().optional(),
  sku: z.string().trim().max(32).nullable().optional(),
  isEnabled: z.boolean().optional(),
});

export const listingImageInputSchema = z.object({
  url: z.url(),
  altText: z.string().trim().max(250).nullable().optional(),
  rank: z.number().int().min(1).optional(),
});

/**
 * Ilan girdisi. Alanlarin cogu istege baglidir; varsayilanlar repository katmaninda uygulanir.
 * Fiyat DOLAR cinsindendir.
 */
export const listingInputSchema = z.object({
  etsyListingId: z.string().trim().min(1).nullable().optional(),
  title: z.string().trim().min(1, "Başlık gerekli").max(140, "Başlık en fazla 140 karakter"),
  description: z.string().trim().min(1, "Açıklama gerekli").max(13000),
  price: z.number().positive("Fiyat sıfırdan büyük olmalı").max(100000),
  currencyCode: z.string().trim().length(3).optional(),
  quantity: z.number().int().min(0).max(999).optional(),
  sku: z.string().trim().max(32).nullable().optional(),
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
  profileId: z.string().trim().min(1).nullable().optional(),
  nicheId: z.string().trim().min(1).nullable().optional(),
  designId: z.string().trim().min(1).nullable().optional(),
  state: z.enum(LISTING_STATES).optional(),
  variations: z
    .array(listingVariationInputSchema)
    .max(100)
    .refine(
      (rows) => new Set(rows.map((r) => r.propertyName)).size <= 2,
      "En fazla 2 varyasyon özelliği (ör. Beden, Renk) kullanılabilir",
    )
    .optional(),
  images: z.array(listingImageInputSchema).max(10).optional(),
});
export type ListingInput = z.input<typeof listingInputSchema>;

