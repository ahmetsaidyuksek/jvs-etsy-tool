// Katalog tipleri. Saf; istemci ve sunucuda kullanilir.
// Yapi: kategori (Giyim, DTF gang sheet, Takı, ...) -> marka -> model. Renkler modele aittir ve VERITABANINDADIR (kullanici ekler).

export const CATALOG_CATEGORIES = ["clothing", "gangSheet", "jewelry", "yardSign", "ornament", "drinkware", "bag", "wallArt", "hat", "doormat"] as const;
export type CatalogCategory = (typeof CATALOG_CATEGORIES)[number];

/** Model turu (filtre ve profil adi icin). */
export const CATALOG_KINDS = [
  "tee",
  "longSleeve",
  "pocketTee",
  "tank",
  "vneck",
  "babyTee",
  "crop",
  "raglan",
  "polo",
  "crewneck",
  "hoodie",
  "zipHoodie",
  "quarterZip",
  "sweatpants",
  "sweatShorts",
  "shorts",
  "onesie",
  "gangSheet",
  "yardSign",
  "ornament",
  "mug",
  "tumbler",
  "glass",
  "tote",
  "otherBag",
  "canvas",
  "poster",
  "framedPoster",
  "cap",
  "trucker",
  "beanie",
  "doormat",
] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

/** Kime yonelik (yalnizca giyim). */
export const CATALOG_AUDIENCES = ["unisex", "women", "men", "youth", "toddler", "baby"] as const;
export type CatalogAudience = (typeof CATALOG_AUDIENCES)[number];

/** Kitle suzgeci: Yetiskin, Unisex, Kadin, Erkek, Cocuk, Erkek cocuk, Kiz cocuk, Bebek. */
export const AUDIENCE_FILTERS = ["adult", "unisex", "women", "men", "kids", "boy", "girl", "baby"] as const;
export type AudienceFilter = (typeof AUDIENCE_FILTERS)[number];

export type CatalogShade = "light" | "dark";
export type CatalogBrand = string;

/** Olculer inc cinsindendir (duz serili kiyafet). */
export type SizeChartRow = { width: number; length: number; sleeve: number };

export type CatalogStyle = {
  key: string;
  category: CatalogCategory;
  brand: CatalogBrand;
  /** Model numarasi, ornegin "1717"; genel urunlerde kisa kod */
  style: string;
  name: string;
  kind: CatalogKind;
  /** Yalnizca giyim */
  audience?: CatalogAudience;
  /** Comfort Colors "Color Blast" (yikanmis, desenli boya) */
  colorBlast?: boolean;
  /** Eski alan: profil adi ve aciklama icin okunur tur ("T-Shirt", "Hoodie"...) */
  garmentType: string;
  fabric: string;
  weightOz?: number;
  weightGsm?: number;
  fit: string;
  features: string;
  sizes: string[];
  /** Bedenler marka sayfasindan dogrulandi mi (degilse tipik beden araligidir) */
  sizesVerified?: boolean;
  sizeChart: Record<string, SizeChartRow>;
};

/** Veritabanindaki model rengi (kullanici ekler). */
export type CatalogColor = { id?: string; name: string; hex: string | null; shade: CatalogShade };
