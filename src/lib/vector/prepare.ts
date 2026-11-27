// Izleme oncesi goruntu hazirlama (saf; imagetracerjs'e bagli degil, ana is parcacigi da kullanir).
import { binarizeAlpha, detectBackgroundColor, hasTransparency, removeBackground, toSilhouette, type Rgb } from "./background";
import type { VectorSettings } from "./options";

export type RawImage = { width: number; height: number; data: Uint8ClampedArray };

export type PrepareInfo = {
  /** Kaldirilan arka plan rengi (yoksa null) */
  background: Rgb | null;
  /** On isleme sonrasi seffaf piksel var mi */
  transparent: boolean;
};

/** Yerinde on isleme: yari seffaflik ikiliye, istenirse arka plan seffaf, tek renk modunda siluet. */
export function prepareImage(img: RawImage, settings: Pick<VectorSettings, "removeBackground" | "singleColor">): PrepareInfo {
  binarizeAlpha(img.data);
  let background: Rgb | null = null;
  if (settings.removeBackground) {
    background = detectBackgroundColor(img.data, img.width, img.height);
    if (background) removeBackground(img.data, background);
  }
  if (settings.singleColor) toSilhouette(img.data);
  return { background, transparent: hasTransparency(img.data) };
}
