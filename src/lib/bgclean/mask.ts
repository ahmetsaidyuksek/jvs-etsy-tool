// Yapay zeka maskesi: model girdisi hazirlama ve maskeyi tam cozunurluge alfa olarak uygulama.
import type { RgbaImage } from "./types";

export const MODEL_SIZE = 1024;
/** IS-Net (rembg "isnet-general-use"): [0,1] girdi, ImageNet ortalamasi cikarilir, std = 1. */
export const MODEL_MEAN = [0.485, 0.456, 0.406];
export const MODEL_STD = [1, 1, 1];

/**
 * Kucultulmus RGBA'yi (size x size) model girdisine cevirir: seffaf alan beyaz uzerine,
 * [0,1] -> (x - mean) / std, CHW float32.
 */
export function rgbaToModelInput(data: ArrayLike<number>, size: number, mean: number[] = MODEL_MEAN, std: number[] = MODEL_STD): Float32Array {
  const plane = size * size;
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    const a = data[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) {
      const v = (data[i * 4 + c] * a + 255 * (1 - a)) / 255;
      out[c * plane + i] = (v - mean[c]) / std[c];
    }
  }
  return out;
}

/**
 * Model ciktisini 0-255 maskeye cevirir. Cikti zaten 0..1 olasilik ise (IS-Net) min-max normalize edilir (rembg gibi);
 * aksi halde logit kabul edilip sigmoid uygulanir.
 */
export function modelOutputToMask(values: ArrayLike<number>): Uint8Array {
  const n = values.length;
  const out = new Uint8Array(n);
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (n === 0) return out;
  if (min >= -1e-4 && max <= 1 + 1e-4) {
    const range = max - min;
    if (range < 1e-6) return out;
    for (let i = 0; i < n; i++) out[i] = Math.round(((values[i] - min) / range) * 255);
  } else {
    for (let i = 0; i < n; i++) out[i] = Math.round(255 / (1 + Math.exp(-values[i])));
  }
  return out;
}

/** Maskeyi (mw x mh) bilineer buyutup alfayla carpar: alfa = alfa * mask / 255. Yerinde. */
export function applyMask(img: RgbaImage, mask: Uint8Array, mw: number, mh: number): void {
  const { width: w, height: h, data } = img;
  const sx = mw / w;
  const sy = mh / h;
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(mh - 1, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(mh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4 + 3;
      if (data[o] === 0) continue;
      const fx = Math.max(0, Math.min(mw - 1, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(mw - 1, x0 + 1);
      const tx = fx - x0;
      const top = mask[y0 * mw + x0] * (1 - tx) + mask[y0 * mw + x1] * tx;
      const bot = mask[y1 * mw + x0] * (1 - tx) + mask[y1 * mw + x1] * tx;
      data[o] = Math.round((data[o] * (top * (1 - ty) + bot * ty)) / 255);
    }
  }
}
