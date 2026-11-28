// Tum temizleme hattini sirayla calistirir (saf; Web Worker'da ve testlerde ayni kod).
import { binarizeAlpha, defaultHoleMax, defaultSpeckMin, despeckle, erodeAlpha, fillSmallHoles, removeAlphaNoise } from "./cleanup";
import { detectBackground } from "./detect";
import { removeColorKey } from "./keying";
import { applyMask } from "./mask";
import { contentBox, cropImage } from "./trim";
import type { CleanSettings, CleanStats, Detection, ResolvedMode, Rgb, RgbaImage } from "./types";

export type AiMask = { data: Uint8Array; width: number; height: number };

export type CleanResult = {
  image: RgbaImage;
  stats: CleanStats;
  /** Orijinal koordinatlarda leke maskesi (1 = silinen leke); null = leke silme kapali. */
  speckMask: Uint8Array | null;
  detection: Detection;
};

export class NeedsMaskError extends Error {
  constructor() {
    super("needs-mask");
  }
}

export function resolveMode(settings: CleanSettings, detection: Detection): ResolvedMode {
  if (settings.mode !== "auto") return settings.mode;
  return detection.kind === "transparent" ? "cleanOnly" : detection.kind;
}

/** `src` degistirilmez (kopya uzerinde calisir). */
export function cleanImage(src: RgbaImage, settings: CleanSettings, mask?: AiMask | null): CleanResult {
  const img: RgbaImage = { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) };
  const detection = detectBackground(img.data, img.width, img.height);
  const mode = resolveMode(settings, detection);
  let bgColor: Rgb | null = null;

  if (mode === "solid") {
    // Algilama duz zemin bulamadiysa sol ust kose pikseli anahtar alinir.
    bgColor = settings.keyColor ?? detection.color ?? { r: img.data[0], g: img.data[1], b: img.data[2] };
    removeColorKey(img, { key: bgColor, tolerance: settings.tolerance, removeEnclosed: settings.removeEnclosed, decontaminate: settings.decontaminate });
  } else if (mode === "complex") {
    if (!mask) throw new NeedsMaskError();
    applyMask(img, mask.data, mask.width, mask.height);
  }

  removeAlphaNoise(img, settings.noiseAlpha);
  if (settings.erode > 0) erodeAlpha(img, settings.erode);

  let speckMask: Uint8Array | null = null;
  let specks = { components: 0, pixels: 0 };
  if (settings.despeckle) {
    speckMask = new Uint8Array(img.width * img.height);
    specks = despeckle(img, settings.speckMinPx ?? defaultSpeckMin(img.width, img.height), speckMask);
  }
  const holesFilled = settings.fillHoles ? fillSmallHoles(img, settings.holeMaxPx ?? defaultHoleMax(img.width, img.height)) : 0;
  if (settings.hardEdges) binarizeAlpha(img);

  let out = img;
  let bbox = { x: 0, y: 0, width: img.width, height: img.height };
  let empty = false;
  const box = contentBox(img, settings.noiseAlpha);
  if (!box) empty = true;
  else if (settings.trim) {
    bbox = box;
    out = cropImage(img, box);
  }
  return {
    image: out,
    detection,
    speckMask,
    stats: {
      originalWidth: src.width,
      originalHeight: src.height,
      width: out.width,
      height: out.height,
      bbox,
      empty,
      mode,
      bgColor,
      specksRemoved: specks.components,
      speckPixels: specks.pixels,
      holesFilled,
    },
  };
}
