// Vektorlestirme secenekleri: onayarlar -> imagetracerjs secenekleri (saf, test edilebilir).

export const DETAIL_PRESETS = ["logo", "balanced", "detailed"] as const;
export type DetailPreset = (typeof DETAIL_PRESETS)[number];

export const MIN_COLORS = 2;
export const MAX_COLORS = 32;
export const DEFAULT_COLORS = 8;
/** Izleme maliyeti icin uzun kenar ust siniri (px). */
export const TRACE_MAX_SIDE = 2500;
/** Bu degerin altindaki girdiler "x2 buyut" secenegi ile izleme oncesi buyutulebilir. */
export const UPSCALE_BELOW_SIDE = 1250;
export const MAX_INPUT_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
/** Ucretli motora gonderilecek dosya ust siniri (Vercel govde siniri ~4,5 MB). */
export const PREMIUM_MAX_BYTES = 4 * 1024 * 1024;
/** Ucretli motor girdisinin uzun kenari (vectorizer.ai varsayilani ~2,1 MP'e kucultur). */
export const PREMIUM_MAX_SIDE = 2048;

/** imagetracerjs'in kullandigimiz seceneklerinin alt kumesi. */
export type TracerOptions = {
  ltres: number;
  qtres: number;
  pathomit: number;
  rightangleenhance: boolean;
  colorsampling: 0 | 1 | 2;
  numberofcolors: number;
  mincolorratio: number;
  colorquantcycles: number;
  blurradius: number;
  blurdelta: number;
  strokewidth: number;
  linefilter: boolean;
  scale: number;
  roundcoords: number;
  viewbox: boolean;
  desc: boolean;
  pal?: { r: number; g: number; b: number; a: number }[];
};

export type VectorSettings = {
  colors: number;
  preset: DetailPreset;
  removeBackground: boolean;
  singleColor: boolean;
  upscale: boolean;
};

export const DEFAULT_SETTINGS: VectorSettings = { colors: DEFAULT_COLORS, preset: "balanced", removeBackground: true, singleColor: false, upscale: false };

export function clampColors(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_COLORS;
  return Math.min(MAX_COLORS, Math.max(MIN_COLORS, Math.round(n)));
}

/** Onayar -> izleyici ayarlari. Daha duzgun (Logo) = daha buyuk esik / daha fazla atlanan kucuk yol. */
const PRESET_BASE: Record<DetailPreset, Pick<TracerOptions, "ltres" | "qtres" | "pathomit" | "blurradius" | "blurdelta" | "rightangleenhance">> = {
  logo: { ltres: 2, qtres: 2, pathomit: 16, blurradius: 1, blurdelta: 24, rightangleenhance: true },
  balanced: { ltres: 1, qtres: 1, pathomit: 8, blurradius: 1, blurdelta: 20, rightangleenhance: true },
  detailed: { ltres: 0.5, qtres: 0.5, pathomit: 2, blurradius: 0, blurdelta: 20, rightangleenhance: false },
};

/**
 * @param hasTransparency gorselde (veya arka plan kaldirildiktan sonra) seffaf piksel var mi: seffaflik paletin bir
 *   girisini kullandigi icin renk sayisina +1 eklenir.
 */
export function buildTracerOptions(settings: VectorSettings, hasTransparency: boolean): TracerOptions {
  const base = PRESET_BASE[settings.preset];
  const common = {
    ...base,
    mincolorratio: 0,
    colorquantcycles: 3,
    strokewidth: 0,
    linefilter: false,
    scale: 1,
    roundcoords: 1,
    viewbox: true,
    desc: false,
  };
  if (settings.singleColor) {
    // Siluet: sabit palet (siyah + seffaf); on isleme maskeyi bu iki renkle boyar.
    return {
      ...common,
      colorsampling: 0,
      numberofcolors: 2,
      pal: [
        { r: 0, g: 0, b: 0, a: 255 },
        { r: 0, g: 0, b: 0, a: 0 },
      ],
    };
  }
  return { ...common, colorsampling: 2, numberofcolors: clampColors(settings.colors) + (hasTransparency ? 1 : 0) };
}

/** Izleme icin hedef boyut: uzun kenar > TRACE_MAX_SIDE ise kucultulur; istenirse kucuk girdi x2 buyutulur. */
export function traceSize(width: number, height: number, upscale: boolean): { width: number; height: number; scale: number; downscaled: boolean; upscaled: boolean } {
  const long = Math.max(width, height);
  let scale = 1;
  if (long > TRACE_MAX_SIDE) scale = TRACE_MAX_SIDE / long;
  else if (upscale && long < UPSCALE_BELOW_SIDE) scale = 2;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
    downscaled: scale < 1,
    upscaled: scale > 1,
  };
}

/** PNG ciktisi: tasarim 4000x4000 icine orani koruyarak sigar, ortalanir. */
export const PNG_CANVAS = 4000;
export function fitInside(width: number, height: number, box: number = PNG_CANVAS): { width: number; height: number; x: number; y: number } {
  const s = Math.min(box / width, box / height);
  const w = Math.max(1, Math.round(width * s));
  const h = Math.max(1, Math.round(height * s));
  return { width: w, height: h, x: Math.floor((box - w) / 2), y: Math.floor((box - h) / 2) };
}

/** PDF sayfa boyutu (inc): uzun kenar 13,333 in (4000 px @ 300 ppi), en/boy orani tasarimin. */
export const PDF_LONG_SIDE_IN = 4000 / 300;
export function pdfPageSize(width: number, height: number): { width: number; height: number } {
  const s = PDF_LONG_SIDE_IN / Math.max(width, height);
  return { width: width * s, height: height * s };
}
