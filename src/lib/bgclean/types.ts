// Arka plan temizleme: ortak tipler ve varsayilan ayarlar.

export type Rgb = { r: number; g: number; b: number };

/** RGBA, satir satir, 4 bayt/piksel (Canvas ImageData ile ayni dizilim). */
export type RgbaImage = { width: number; height: number; data: Uint8ClampedArray };

export type BgKind = "transparent" | "solid" | "complex";
export type Detection = { kind: BgKind; color: Rgb | null; transparentFraction: number };

export type Mode = "auto" | "solid" | "complex" | "cleanOnly";
export type ResolvedMode = "solid" | "complex" | "cleanOnly";

export type CleanSettings = {
  mode: Mode;
  /** Renk anahtari toleransi (CIE Lab uzakligi, deltaE76). */
  tolerance: number;
  /** El ile secilen anahtar renk (damla); null = otomatik algilanan. */
  keyColor: Rgb | null;
  /** Kenara bagli olmayan (harf ici vb.) ayni renkli alanlari da sil. */
  removeEnclosed: boolean;
  /** Kenar piksellerinde anahtar rengi cikar (hale/beyaz cerceve kalmasin). */
  decontaminate: boolean;
  /** Bu alfanin altindaki (0-255) soluk gurultu tam seffaf yapilir. */
  noiseAlpha: number;
  despeckle: boolean;
  /** Bundan kucuk opak parcalar leke sayilir; null = goruntu boyutuna gore otomatik. */
  speckMinPx: number | null;
  fillHoles: boolean;
  /** Bundan kucuk seffaf delikler doldurulur; null = otomatik. */
  holeMaxPx: number | null;
  /** Hale temizligi: alfayi kenardan 0-2 piksel erit. */
  erode: 0 | 1 | 2;
  /** Alfayi %50'de ikiliye cevir (DTF icin sert kenar). */
  hardEdges: boolean;
  trim: boolean;
};

export const DEFAULT_SETTINGS: CleanSettings = {
  mode: "auto",
  tolerance: 14,
  keyColor: null,
  removeEnclosed: false,
  decontaminate: true,
  noiseAlpha: 12,
  despeckle: true,
  speckMinPx: null,
  fillHoles: false,
  holeMaxPx: null,
  erode: 0,
  hardEdges: false,
  trim: true,
};

export type CleanStats = {
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  /** Kirpma dikdortgeni (orijinal koordinatlarda); trim kapaliysa tum goruntu. */
  bbox: { x: number; y: number; width: number; height: number };
  empty: boolean;
  mode: ResolvedMode;
  bgColor: Rgb | null;
  specksRemoved: number;
  speckPixels: number;
  holesFilled: number;
};
