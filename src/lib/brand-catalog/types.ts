// Marka katalogu tipleri. Saf; istemci ve sunucuda kullanilir.
export type CatalogShade = "light" | "dark";
export type CatalogBrand = "Comfort Colors" | "Gildan";
export type HexSource = "photo" | "estimated" | "official";

export type CatalogColor = {
  name: string;
  /** Marka fotografindan TAHMINI renk (yalnizca arayuz noktasi icin) */
  hex: string;
  /** Onerilen ton; kullanicinin kendi tonu her zaman onceliklidir */
  shade: CatalogShade;
  /** Koyu/acik siniri belirsiz renk */
  borderline: boolean;
  hexSource: HexSource;
};

/** Olculer inc cinsindendir (duz serili kiyafet). */
export type SizeChartRow = { width: number; length: number; sleeve: number };

export type CatalogStyle = {
  key: string;
  brand: CatalogBrand;
  /** Model numarasi, ornegin "1717" */
  style: string;
  name: string;
  garmentType: string;
  fabric: string;
  weightOz: number;
  weightGsm: number;
  fit: string;
  features: string;
  sizes: string[];
  sizeChart: Record<string, SizeChartRow>;
  colors: CatalogColor[];
};
