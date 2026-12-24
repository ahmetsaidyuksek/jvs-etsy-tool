// Katalog tipleri. Saf; istemci ve sunucuda kullanilir.
// Yapi: ana tur (CatalogCategory) -> marka (CatalogBrand) -> model (CatalogModel) -> renkler (CatalogColor). Hepsini kullanici ekler.

import type { FlexibleSpec } from "./product-spec";

export type CatalogShade = "light" | "dark";

/** Olculer inc cinsindendir (duz serili kiyafet). */
export type SizeChartRow = { width: number; length: number; sleeve: number };

/** Sablon kodlari ve profil olusturma icin modelin cozulmus hali. `key` = model kimligi. */
export type CatalogStyle = {
  key: string;
  categoryId: string;
  category: string;
  subcategoryId?: string | null;
  subcategory?: string | null;
  brandId: string;
  brand: string;
  /** Model numarasi / kodu (bos olabilir) */
  style: string;
  name: string;
  /** Serbest tur metni ("Kisa kollu tisort", "Hoodie"...) */
  kind: string;
  /** Yas grubu (cinsiyetten once secilir) */
  ageGroup: AgeGroup;
  /** Cinsiyet listesi (ornegin Unisex, Women, Men) */
  audience: string[];
  /** Baski yerleri (On, Arka, Sag kol...) - mockup Tasarim yeri secenekleri */
  printPlaces: string[];
  /** Mockup gorunumleri (Model, Flat lay...) - mockup Gorunum secenekleri */
  mockupViews: string[];
  /** Profil adi ve aciklama icin okunur tur (kind ile ayni) */
  garmentType: string;
  fabric: string;
  fit: string;
  features: string;
  care: string;
  notes: string;
  sizes: string[];
  sizeChart: Record<string, SizeChartRow>;
  /** Etkin Etsy kategorisi: modelinki, yoksa ana turun varsayilani */
  taxonomyId?: number | null;
  /** Ana turun varsayilan kategorisi */
  categoryTaxonomyId?: number | null;
  /** Modelin kendi secimi (bos = ana turden) */
  ownTaxonomyId?: number | null;
  /** Beden basina bos urun maliyeti (USD) */
  costs?: Record<string, number>;
  /** Olmayan beden-renk kombinasyonlari: "3XL|<colorId>" */
  unavailable?: string[];
  /** Modelin renkleri (ana liste kimlikleri) */
  colorIds?: string[];
  /** Renk kimligi -> ad ({availability} kodu icin) */
  colorNames?: Record<string, string>;
  /** Null means legacy apparel model; flexible product data is additive. */
  productSpec?: FlexibleSpec | null;
  supplierNames?: string[];
};

/** Veritabanindaki model rengi (kullanici ekler). */
export type CatalogColor = { id?: string; name: string; hex: string | null; shade: CatalogShade };

/** Model turu onerileri (datalist) */
export const KIND_SUGGESTIONS = ["Short-sleeve T-shirt", "Long-sleeve T-shirt", "Sweatshirt", "Hoodie", "Baby tee", "V-neck", "Tank top", "Color Blast", "Sweat shorts", "Sweatpants", "Baby bodysuit", "Mug", "Tumbler", "Tote bag", "Canvas print", "Poster", "Hat", "Doormat", "Ornament", "Sign", "Gang sheet"] as const;
/** Kime onerileri (datalist) */
export const AGE_GROUPS = ["adult", "youth", "baby", "unspecified"] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];
export const toAgeGroup = (v: unknown): AgeGroup => (v === "youth" || v === "baby" || v === "unspecified" ? v : "adult");
/** Cinsiyet: iki secenek; unisex = ikisi birden (ornegin kadin modeli yalnizca Female). */
export const GENDERS = ["Male", "Female"] as const;
export type Gender = (typeof GENDERS)[number];
/** Eski kayitlar (Unisex, Women, Men, Girls, Boys...) -> Male / Female. */
export function toGenders(list: readonly string[]): Gender[] {
  const out = new Set<Gender>();
  for (const raw of list) {
    const v = raw.trim().toLowerCase();
    if (["male", "men", "man", "boys", "boy", "erkek", "unisex"].includes(v)) out.add("Male");
    if (["female", "women", "woman", "girls", "girl", "kadın", "kadin", "unisex"].includes(v)) out.add("Female");
  }
  return GENDERS.filter((g) => out.has(g));
}


/** Veritabanindaki cinsiyet alani: JSON dizi (["Unisex","Women","Men"]); eski kayitlarda duz metin olabilir. Ilk deger ana kitledir. */
export function audienceList(stored: string | null | undefined): string[] {
  const raw = (stored ?? "").trim();
  let list: unknown = null;
  if (raw.startsWith("[")) {
    try {
      list = JSON.parse(raw);
    } catch {
      list = null;
    }
  }
  const items = Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : raw.split(",");
  return [...new Set(items.map((x) => x.trim()).filter(Boolean))];
}
