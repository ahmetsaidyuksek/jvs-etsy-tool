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
  /** Serbest kitle metni ("Unisex", "Kadin"...) */
  audience: string;
  /** Profil adi ve aciklama icin okunur tur (kind ile ayni) */
  garmentType: string;
  fabric: string;
  fit: string;
  features: string;
  care: string;
  notes: string;
  sizes: string[];
  sizeChart: Record<string, SizeChartRow>;
};

/** Veritabanindaki model rengi (kullanici ekler). */
export type CatalogColor = { id?: string; name: string; hex: string | null; shade: CatalogShade };

/** Ana tur eklerken hizli oneriler (kullanici istediğini yazabilir). */
export const CATEGORY_SUGGESTIONS = ["Giyim", "DTF gang sheet", "Takı", "Bahçe tabelası", "Süs (ornament)", "Bardak ve kupa", "Çanta", "Tablo ve poster", "Şapka", "Paspas"] as const;
/** Model turu onerileri (datalist) */
export const KIND_SUGGESTIONS = ["Kısa kollu tişört", "Uzun kollu tişört", "Sweatshirt", "Hoodie", "Baby tee", "V yaka", "Atlet", "Color Blast", "Sweat şort", "Eşofman altı", "Bebek zıbın", "Kupa", "Termos bardak", "Bez çanta", "Kanvas tablo", "Poster", "Şapka", "Paspas", "Süs", "Tabela", "Gang sheet"] as const;
/** Kime onerileri (datalist) */
export const AUDIENCE_SUGGESTIONS = ["Unisex", "Yetişkin", "Kadın", "Erkek", "Çocuk", "Erkek çocuk", "Kız çocuk", "Bebek"] as const;
