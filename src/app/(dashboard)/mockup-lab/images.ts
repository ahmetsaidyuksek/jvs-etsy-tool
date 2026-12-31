import { detectPrintArea, LOW_CONFIDENCE } from "@/lib/mockups/detect";
import { type PrintArea, clamp01 } from "@/lib/mockups/geometry";
import { outputSize } from "@/lib/mockups/plan";
import { composeToCanvas, type DrawableImage } from "@/lib/mockups/render";

export type Photo = DrawableImage & { name: string };
export type Fit = { x: number; y: number; w: number; h: number; angle: number; scale: number; fallback: boolean };

export function surface(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function inkBounds(pixels: Uint8ClampedArray, w: number, h: number) {
  let left = w, right = -1, top = h, bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels[4 * (y * w + x) + 3] < 5) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

export async function decode(file: File, design: boolean): Promise<Photo> {
  if (file.size > 30 * 1024 * 1024 || !(design ? file.type === "image/png" : /^image\/(jpeg|png|webp)$/.test(file.type))) throw Error("invalid");
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = outputSize(bitmap.width, bitmap.height, 3200);
    const image = surface(width, height);
    const ctx = image.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0, width, height);
    if (!design) return { name: file.name, width, height, source: image };
    const bounds = inkBounds(ctx.getImageData(0, 0, width, height).data, width, height);
    if (!bounds) throw Error("empty");
    const { x, y, w, h } = bounds;
    const source = surface(w, h);
    source.getContext("2d")!.drawImage(image, x, y, w, h, 0, 0, w, h);
    return { name: file.name, width: w, height: h, source };
  } finally {
    bitmap.close();
  }
}

export function detect(photo: Photo): Fit {
  const { width, height } = outputSize(photo.width, photo.height, 320);
  const ctx = surface(width, height).getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(photo.source, 0, 0, width, height);
  const result = detectPrintArea(ctx.getImageData(0, 0, width, height).data, width, height);
  const fallback = !result.ok || result.confidence < LOW_CONFIDENCE;
  const { x, y, w, h } = fallback ? { x: 0.3, y: 0.26, w: 0.4, h: 0.48 } : result.box;
  return { x: x + w / 2, y: y + h / 2, w, h, scale: 100, angle: fallback ? 0 : Math.round(result.rotationDeg), fallback };
}

export function placement(fit: Fit): PrintArea {
  const w = fit.w * fit.scale / 100, h = fit.h * fit.scale / 100;
  return { id: "lab", role: "front", alignH: "center", alignV: "middle", rotation: fit.angle,
    x: clamp01(fit.x) - w / 2, y: clamp01(fit.y) - h / 2, w, h };
}

export function current(canvas: HTMLCanvasElement, blank: Photo, art: Photo | null, fit: Fit) {
  composeToCanvas(canvas, { blank, items: art ? [{ image: art, area: placement(fit) }] : [], ...outputSize(blank.width, blank.height, 1100) });
}
