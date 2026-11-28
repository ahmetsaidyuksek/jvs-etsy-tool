// Renk matematigi: sRGB -> CIE Lab (D65), deltaE76 ve kenar rengi cozme.
import type { Rgb } from "./types";

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);

/** Lab degerini `out[0..2]` dizisine yazar. */
export function rgbToLab(r: number, g: number, b: number, out: Float32Array | number[]): void {
  const lr = LIN[r], lg = LIN[g], lb = LIN[b];
  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;
  const fx = f(x), fy = f(y), fz = f(z);
  out[0] = 116 * fy - 16;
  out[1] = 500 * (fx - fy);
  out[2] = 200 * (fy - fz);
}

/** Iki renk arasindaki algisal uzaklik (deltaE76). */
export function deltaE(a: Rgb, b: Rgb): number {
  const la = [0, 0, 0], lb = [0, 0, 0];
  rgbToLab(a.r, a.g, a.b, la);
  rgbToLab(b.r, b.g, b.b, lb);
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
}

/**
 * Piksel p = a*F + (1-a)*K karisimindan on plan rengi F'yi geri kazanir (K anahtar/arka plan rengi).
 * a <= 0 veya a >= 1 ise p aynen doner; sonuc 0-255'e kirpilir.
 */
export function unpremultiply(p: Rgb, key: Rgb, alpha: number): Rgb {
  if (alpha <= 0 || alpha >= 1) return p;
  const c = (pv: number, kv: number) => Math.max(0, Math.min(255, Math.round((pv - (1 - alpha) * kv) / alpha)));
  return { r: c(p.r, key.r), g: c(p.g, key.g), b: c(p.b, key.b) };
}
