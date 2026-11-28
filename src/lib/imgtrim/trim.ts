// Bosluk kirpma: SAF modul (tarayicida ve testlerde ayni kod). Pikseller DEGISMEZ; yalnizca kenardaki bos alan kesilir.
// - Seffaf kenarli gorsel: alfasi esigin ustundeki piksellerin sinir kutusu.
// - Opak gorsel (duz zemin, ornegin beyaz JPG): kenarin baskin rengine toleranstan uzak piksellerin sinir kutusu (zemin silinmez).
import { deltaE } from "./color";

export type Rgb = { r: number; g: number; b: number };
/** RGBA, satir satir, 4 bayt/piksel (Canvas ImageData ile ayni dizilim). */
export type RgbaImage = { width: number; height: number; data: Uint8ClampedArray };
export type Box = { x: number; y: number; width: number; height: number };

export type TrimMode = "auto" | "alpha" | "color";
export type ResolvedTrimMode = "alpha" | "color";

export type TrimSettings = {
  mode: TrimMode;
  /** Seffaf kipte: bu alfanin (0-255) ustundeki piksel icerik sayilir; altindaki soluk gurultu kirpmayi engellemez. */
  alphaThreshold: number;
  /** Renk kipinde: kenar rengine algisal uzaklik (deltaE76); bundan yakin piksel zemin sayilir. */
  tolerance: number;
};

export const DEFAULT_TRIM: TrimSettings = { mode: "auto", alphaThreshold: 8, tolerance: 10 };

/** Kenar pikselinin seffaf sayilma siniri. */
const TRANSPARENT_BELOW = 250;

export type TrimDetection = { mode: ResolvedTrimMode; bgColor: Rgb | null };

function borderIndices(width: number, height: number): number[] {
  const idx: number[] = [];
  for (let x = 0; x < width; x++) idx.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) idx.push(y * width, y * width + width - 1);
  return idx;
}

/** Kenar piksellerinin yarisi ya da fazlasi seffafsa "alpha"; yoksa "color" ve kenarin baskin rengi. */
export function detectTrim(img: RgbaImage): TrimDetection {
  const { width, height, data } = img;
  const border = borderIndices(width, height);
  if (border.length === 0) return { mode: "alpha", bgColor: null };
  let transparent = 0;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (const p of border) {
    const i = p * 4;
    if (data[i + 3] < TRANSPARENT_BELOW) {
      transparent++;
      continue;
    }
    const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
    const b = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    b.n++;
    b.r += data[i];
    b.g += data[i + 1];
    b.b += data[i + 2];
    buckets.set(key, b);
  }
  if (transparent * 2 >= border.length) return { mode: "alpha", bgColor: null };
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const b of buckets.values()) if (!best || b.n > best.n) best = b;
  return { mode: "color", bgColor: best ? { r: Math.round(best.r / best.n), g: Math.round(best.g / best.n), b: Math.round(best.b / best.n) } : null };
}

/** Pikselin icerik olup olmadigini soyleyen fonksiyon (renk kipinde ayni renk tekrar hesaplanmasin diye onbellekli). */
function contentTest(img: RgbaImage, mode: ResolvedTrimMode, bg: Rgb | null, s: TrimSettings): (p: number) => boolean {
  const d = img.data;
  if (mode === "alpha" || !bg) return (p) => d[p * 4 + 3] > s.alphaThreshold;
  const cache = new Map<number, boolean>();
  return (p) => {
    const i = p * 4;
    // Renk kipinde de seffaf piksel icerik degildir
    if (d[i + 3] <= s.alphaThreshold) return false;
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    let v = cache.get(key);
    if (v === undefined) {
      v = deltaE({ r: d[i], g: d[i + 1], b: d[i + 2] }, bg) > s.tolerance;
      cache.set(key, v);
    }
    return v;
  };
}

/** Icerigin sinir kutusu; kenarlardan iceri tarar (genelde yalnizca bosluk pikselleri okunur). Icerik yoksa null. */
export function findContentBox(img: RgbaImage, isContent: (p: number) => boolean): Box | null {
  const { width: w, height: h } = img;
  const rowHas = (y: number, x0: number, x1: number) => {
    for (let x = x0; x <= x1; x++) if (isContent(y * w + x)) return true;
    return false;
  };
  const colHas = (x: number, y0: number, y1: number) => {
    for (let y = y0; y <= y1; y++) if (isContent(y * w + x)) return true;
    return false;
  };
  let top = 0;
  while (top < h && !rowHas(top, 0, w - 1)) top++;
  if (top === h) return null;
  let bottom = h - 1;
  while (bottom > top && !rowHas(bottom, 0, w - 1)) bottom--;
  let left = 0;
  while (left < w - 1 && !colHas(left, top, bottom)) left++;
  let right = w - 1;
  while (right > left && !colHas(right, top, bottom)) right--;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** Kutuya gore keser (kenar boslugu yok, yeniden boyutlandirma yok). */
export function cropImage(img: RgbaImage, box: Box): RgbaImage {
  const out = new Uint8ClampedArray(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const s = ((box.y + y) * img.width + box.x) * 4;
    out.set(img.data.subarray(s, s + box.width * 4), y * box.width * 4);
  }
  return { width: box.width, height: box.height, data: out };
}

export type TrimResult = {
  image: RgbaImage;
  mode: ResolvedTrimMode;
  bgColor: Rgb | null;
  /** Kirpma kutusu (orijinal koordinatlarda); icerik yoksa tum goruntu. */
  box: Box;
  /** Kesilen kenarlar (px). */
  margins: { top: number; right: number; bottom: number; left: number };
  empty: boolean;
};

/** `src` degistirilmez. Icerik bulunamazsa goruntu aynen doner (`empty`). */
export function trimImage(src: RgbaImage, settings: TrimSettings): TrimResult {
  const det = detectTrim(src);
  const mode: ResolvedTrimMode = settings.mode === "auto" ? det.mode : settings.mode;
  const bgColor = mode === "color" ? (det.bgColor ?? { r: src.data[0], g: src.data[1], b: src.data[2] }) : null;
  const box = findContentBox(src, contentTest(src, mode, bgColor, settings));
  const full: Box = { x: 0, y: 0, width: src.width, height: src.height };
  const b = box ?? full;
  return {
    image: box ? cropImage(src, box) : { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) },
    mode,
    bgColor,
    box: b,
    margins: { top: b.y, left: b.x, bottom: src.height - b.y - b.height, right: src.width - b.x - b.width },
    empty: box === null,
  };
}
