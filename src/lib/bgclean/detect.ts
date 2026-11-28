// Arka plan turu algilama: seffaf / duz zemin / karmasik.
import { deltaE } from "./color";
import type { Detection, Rgb } from "./types";

const TRANSPARENT_BELOW = 250;
const BORDER_TRANSPARENT_FRACTION = 0.5;
const IMAGE_TRANSPARENT_FRACTION = 0.02;
const SOLID_BORDER_FRACTION = 0.95;
/** Duz zemin algisinda kenar renginin tek renge uzakligi (deltaE). */
export const SOLID_DETECT_TOLERANCE = 10;

function borderIndices(width: number, height: number): number[] {
  const idx: number[] = [];
  for (let x = 0; x < width; x++) idx.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) idx.push(y * width, y * width + width - 1);
  return idx;
}

/**
 * Sira: (1) kenarin >= %50'si seffafsa "seffaf"; (2) kenarin >= %95'i tek renge yakinsa "duz zemin" (renk dondurulur);
 * (3) tum goruntude >= %2 seffaf piksel varsa "seffaf"; (4) aksi "karmasik".
 */
export function detectBackground(data: ArrayLike<number>, width: number, height: number): Detection {
  const n = width * height;
  let transparentAll = 0;
  for (let i = 3; i < n * 4; i += 4) if (data[i] < TRANSPARENT_BELOW) transparentAll++;
  const transparentFraction = n > 0 ? transparentAll / n : 0;

  const border = borderIndices(width, height);
  if (border.length === 0) return { kind: "complex", color: null, transparentFraction };
  let borderTransparent = 0;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (const p of border) {
    const i = p * 4;
    if (data[i + 3] < TRANSPARENT_BELOW) {
      borderTransparent++;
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
  if (borderTransparent / border.length >= BORDER_TRANSPARENT_FRACTION) return { kind: "transparent", color: null, transparentFraction };

  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const b of buckets.values()) if (!best || b.n > best.n) best = b;
  if (best) {
    const color: Rgb = { r: Math.round(best.r / best.n), g: Math.round(best.g / best.n), b: Math.round(best.b / best.n) };
    let close = 0;
    for (const p of border) {
      const i = p * 4;
      if (data[i + 3] < TRANSPARENT_BELOW) continue;
      if (deltaE({ r: data[i], g: data[i + 1], b: data[i + 2] }, color) <= SOLID_DETECT_TOLERANCE) close++;
    }
    if (close / border.length >= SOLID_BORDER_FRACTION) return { kind: "solid", color, transparentFraction };
  }
  if (transparentFraction >= IMAGE_TRANSPARENT_FRACTION) return { kind: "transparent", color: null, transparentFraction };
  return { kind: "complex", color: null, transparentFraction };
}
