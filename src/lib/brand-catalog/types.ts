// Katalog tipleri. Saf; istemci ve sunucuda kullanilir.
// Yapi: ana tur (CatalogCategory) -> marka (CatalogBrand) -> model (CatalogModel) -> renkler (CatalogColor). Hepsini kullanici ekler.

export type CatalogShade = "light" | "dark";

/** Olculer inc cinsindendir (duz serili kiyafet). */
export type SizeChartRow = { width: number; length: number; sleeve: number };

/** Sablon kodlari ve profil olusturma icin modelin cozulmus hali. `key` = model kimligi. */
export type CatalogStyle = {
  key: string;
  categoryId: string;
  category: string;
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
};

/** Veritabanindaki model rengi (kullanici ekler). */
export type CatalogColor = { id?: string; name: string; hex: string | null; shade: CatalogShade };

/** Model turu onerileri (datalist) */
export const KIND_SUGGESTIONS = ["Kısa kollu tişört", "Uzun kollu tişört", "Sweatshirt", "Hoodie", "Baby tee", "V yaka", "Atlet", "Color Blast", "Sweat şort", "Eşofman altı", "Bebek zıbın", "Kupa", "Termos bardak", "Bez çanta", "Kanvas tablo", "Poster", "Şapka", "Paspas", "Süs", "Tabela", "Gang sheet"] as const;
/** Kime onerileri (datalist) */
export const AGE_GROUPS = ["adult", "youth"] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];
export const toAgeGroup = (v: unknown): AgeGroup => (v === "youth" ? "youth" : "adult");
/** Yas grubuna gore hazir cinsiyet onerileri */
export const AUDIENCE_SUGGESTIONS: Record<AgeGroup, readonly string[]> = { adult: ["Unisex", "Women", "Men"], youth: ["Unisex", "Girls", "Boys"] };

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
