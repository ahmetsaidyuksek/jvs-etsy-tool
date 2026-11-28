// Bos alani kirpma: alfasi esigin ustundeki piksellerin sinir kutusu.
import type { RgbaImage } from "./types";

export type Box = { x: number; y: number; width: number; height: number };

/** Alfa > threshold olan piksellerin sinir kutusu; yoksa null. */
export function contentBox(img: RgbaImage, threshold: number): Box | null {
  const { width: w, height: h, data } = img;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (data[(row + x) * 4 + 3] > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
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
