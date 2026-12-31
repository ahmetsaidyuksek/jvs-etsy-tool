import { outputSize } from "@/lib/mockups/plan";
import { fabricMaps, printInk, type Finish } from "./fabric";
import { placement, surface, type Photo, type Fit } from "./images";

// Cache only preview textures. Replacing the file releases the previous maps.
const cache = new WeakMap<Photo, ReturnType<typeof fabricMaps>>();

export function printFabric(canvas: HTMLCanvasElement, blank: Photo, art: Photo, fit: Fit, finish: Finish, cap = 1100) {
  const { width, height } = outputSize(blank.width, blank.height, cap);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(blank.source, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height);
  let maps = cap === 1100 ? cache.get(blank) : undefined;
  if (!maps) {
    maps = fabricMaps(pixels.data, width, height);
    if (cap === 1100) cache.set(blank, maps);
  }
  const area = placement(fit);
  const scale = Math.min(area.w * width / art.width, area.h * height / art.height);
  const pw = art.width * scale, ph = art.height * scale;
  // A clear one-pixel border gives bilinear sampling a transparent neighbor.
  const iw = Math.max(1, Math.round(pw)), ih = Math.max(1, Math.round(ph));
  const ink = surface(iw + 2, ih + 2).getContext("2d")!;
  ink.imageSmoothingQuality = "high";
  ink.drawImage(art.source, 1, 1, iw, ih);
  printInk(pixels, maps, ink.getImageData(0, 0, iw + 2, ih + 2), {
    cx: fit.x * width, cy: fit.y * height, width: pw, height: ph, radians: fit.angle * Math.PI / 180,
  }, finish);
  ctx.putImageData(pixels, 0, 0);
}
