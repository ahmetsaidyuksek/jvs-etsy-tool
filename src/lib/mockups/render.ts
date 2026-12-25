// Mockup cizimi: canvas (yalnizca tarayici). Bos mockup + baski kutularina yerlestirilen tasarimlar -> JPEG.
// Tasarim kumasin ustune "basilmis" gorunur: perspektif/donme, kumas golgesi ve kirisik (bkz. realism.ts).
import { drawBadges, type MockupBadges } from "./badges";
import { areaShading, areaWarp, placeDesignCorners, type Point, type PrintArea, type Quad } from "./geometry";
import { JPEG_QUALITY, OUTPUT_MAX_SIDE, outputSize, type PlanMockup, type RenderJob } from "./plan";
import {
  WARP_BLUR_FRACTION,
  WARP_MAX_FRACTION,
  affineFromTriangles,
  applyShading,
  boxBlur,
  buildMesh,
  expandTriangle,
  luminanceFromRgba,
  meshSizeFor,
  robustGradientMax,
  sampleDisplacement,
  weightedMean,
} from "./realism";

export type DrawableImage = { source: CanvasImageSource; width: number; height: number };

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

/**
 * `readback`: yalnizca piksel OKUNACAK tuvaller icin (willReadFrequently -> CPU). Cizim yapilan tuvallerde
 * false kalmali: aksi halde yuzlerce kirpmali ucgen cizimi yazilimla yapilir ve cok yavaslar.
 */
function getCtx(canvas: AnyCanvas, readback = false): Ctx2D {
  const ctx = canvas.getContext("2d", { willReadFrequently: readback }) as Ctx2D | null;
  if (!ctx) throw new Error("Canvas is unavailable.");
  return ctx;
}

function freeCanvas(c: AnyCanvas): void {
  c.width = 0; // bellegi hemen birak
  c.height = 0;
}

function canvasToJpeg(canvas: AnyCanvas, quality: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== "undefined" && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type: "image/jpeg", quality });
  }
  return new Promise((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create JPEG."))), "image/jpeg", quality);
  });
}

/** Tasarim cok buyukse (hedefin >2 kati) yari yariya kucultur: aliasing azalir, bellek/sure duser. */
function prescale(
  image: DrawableImage,
  destW: number,
  destH: number,
  canvasFactory: typeof makeCanvas,
): { source: CanvasImageSource; w: number; h: number; dispose: () => void } {
  let source = image.source;
  let w = image.width;
  let h = image.height;
  let own: AnyCanvas | null = null;
  while (w > 2 * destW && h > 2 * destH && w > 1 && h > 1) {
    const nw = Math.max(1, Math.ceil(w / 2));
    const nh = Math.max(1, Math.ceil(h / 2));
    const c = canvasFactory(nw, nh);
    const cctx = getCtx(c);
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = "high";
    cctx.drawImage(source, 0, 0, nw, nh);
    if (own) freeCanvas(own);
    own = c;
    source = c;
    w = nw;
    h = nh;
  }
  return {
    source,
    w,
    h,
    dispose: () => {
      if (own) freeCanvas(own);
    },
  };
}

/** Ucgenler arasi dikis cizgilerini gizlemek icin kirpma ucgeninin disa genisletilme payi (px). */
const SEAM_PX = 0.6;

const edgeLen = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Tek tasarimi hedef tuvale gercekci cizer: perspektif/donme + kumas golgesi + kirisik. */
function drawItem(ctx: Ctx2D, blankCtx: Ctx2D, width: number, height: number, area: PrintArea, image: DrawableImage, canvasFactory:typeof makeCanvas): void {
  const corners = placeDesignCorners(area, width, height, image.width, image.height);
  if (!corners) return;
  const shading = Math.min(1, Math.max(0, areaShading(area)));
  const warp = Math.min(1, Math.max(0, areaWarp(area)));

  const topW = (edgeLen(corners[0], corners[1]) + edgeLen(corners[3], corners[2])) / 2;
  const sideH = (edgeLen(corners[0], corners[3]) + edgeLen(corners[1], corners[2])) / 2;
  const shorter = Math.min(topW, sideH);
  if (!(shorter > 0.5)) return;

  // Kirisik en fazla maxPx kaydirir; katman bolgesi bu kadar tasmaya yer birakir.
  const maxPx = WARP_MAX_FRACTION * shorter * warp;
  const margin = Math.ceil(maxPx) + 3;
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const bx0 = Math.max(0, Math.floor(Math.min(...xs)) - margin);
  const by0 = Math.max(0, Math.floor(Math.min(...ys)) - margin);
  const bx1 = Math.min(width, Math.ceil(Math.max(...xs)) + margin);
  const by1 = Math.min(height, Math.ceil(Math.max(...ys)) + margin);
  const rw = bx1 - bx0;
  const rh = by1 - by0;
  if (rw <= 0 || rh <= 0) return;

  // Yalnizca bos mockup'in bu bolgesi (onceki tasarimlar golge/kirisik hesabina karismaz).
  let lumShade: Float32Array | null = null;
  let displace: ((x: number, y: number) => Point) | undefined;
  if (shading > 0 || warp > 0) {
    const blank = blankCtx.getImageData(bx0, by0, rw, rh);
    const lum = luminanceFromRgba(blank.data);
    if (shading > 0) {
      lumShade = boxBlur(lum, rw, rh, Math.min(2, Math.max(1, Math.round(shorter / 600))), 2);
    }
    if (warp > 0) {
      const radius = Math.max(3, Math.round(WARP_BLUR_FRACTION * shorter));
      const heavy = boxBlur(lum, rw, rh, radius, 3);
      const step = Math.max(1, Math.round(radius / 2));
      const rect = { x0: Math.min(...xs) - bx0, y0: Math.min(...ys) - by0, x1: Math.max(...xs) - bx0, y1: Math.max(...ys) - by0 };
      const scale = maxPx / robustGradientMax(heavy, rw, rh, rect, step);
      displace = (x, y) => sampleDisplacement(heavy, rw, rh, x, y, scale, maxPx, step);
    }
  }

  const local = corners.map((p) => ({ x: p.x - bx0, y: p.y - by0 })) as Quad;
  const mesh = buildMesh(local, meshSizeFor(shorter), displace);
  if (!mesh) return;

  const src = prescale(image, topW, sideH, canvasFactory);
  const layer = canvasFactory(rw, rh);
  try {
    const lctx = getCtx(layer);
    lctx.imageSmoothingEnabled = true;
    lctx.imageSmoothingQuality = "high";
    const { x, y, u, v, tris } = mesh;
    for (let t = 0; t < tris.length; t += 3) {
      const ia = tris[t];
      const ib = tris[t + 1];
      const ic = tris[t + 2];
      const s3 = [
        { x: u[ia] * src.w, y: v[ia] * src.h },
        { x: u[ib] * src.w, y: v[ib] * src.h },
        { x: u[ic] * src.w, y: v[ic] * src.h },
      ];
      const d3 = [
        { x: x[ia], y: y[ia] },
        { x: x[ib], y: y[ib] },
        { x: x[ic], y: y[ic] },
      ];
      const m = affineFromTriangles(s3, d3);
      if (!m) continue;
      const e = expandTriangle(d3, SEAM_PX);
      // Kaynakta yalnizca ucgenin sinir kutusu (+pay) cizilir.
      const sx0 = Math.max(0, Math.floor(Math.min(s3[0].x, s3[1].x, s3[2].x)) - 2);
      const sy0 = Math.max(0, Math.floor(Math.min(s3[0].y, s3[1].y, s3[2].y)) - 2);
      const sx1 = Math.min(src.w, Math.ceil(Math.max(s3[0].x, s3[1].x, s3[2].x)) + 2);
      const sy1 = Math.min(src.h, Math.ceil(Math.max(s3[0].y, s3[1].y, s3[2].y)) + 2);
      if (sx1 <= sx0 || sy1 <= sy0) continue;
      lctx.save();
      lctx.beginPath();
      lctx.moveTo(e[0].x, e[0].y);
      lctx.lineTo(e[1].x, e[1].y);
      lctx.lineTo(e[2].x, e[2].y);
      lctx.closePath();
      lctx.clip();
      lctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
      lctx.drawImage(src.source, sx0, sy0, sx1 - sx0, sy1 - sy0, sx0, sy0, sx1 - sx0, sy1 - sy0);
      lctx.restore();
    }
    if (lumShade) {
      const img = lctx.getImageData(0, 0, rw, rh);
      applyShading(img.data, lumShade, weightedMean(lumShade, img.data), shading);
      lctx.putImageData(img, 0, 0);
    }
    ctx.drawImage(layer, bx0, by0);
  } finally {
    freeCanvas(layer);
    src.dispose();
  }
}

/**
 * Bos mockup + tasarimlari `target` tuvaline (width x height) cizer: beyaz zemin, bos mockup, sonra her
 * oge icin perspektifli/golgeli/kirisikli tasarim. Senkrondur; canli onizleme kucuk boyutta cagirabilir.
 * `target` boyutu burada ayarlanir; tuvali serbest birakmak cagiranin isidir.
 */
export function composeToCanvas(
  target: AnyCanvas,
  args: { blank: DrawableImage; items: { area: PrintArea; image: DrawableImage }[]; width: number; height: number },
  canvasFactory: typeof makeCanvas = makeCanvas,
): void {
  const { width, height } = args;
  target.width = width;
  target.height = height;
  const ctx = getCtx(target);
  // Seffaf PNG mockup'lar JPEG'de siyah olmasin.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(args.blank.source, 0, 0, width, height);
  if (args.items.length === 0) return;
  // Golge/kirisik her zaman yalin bos mockup'tan okunur: ayri bir kopya tutulur.
  const blankCopy = canvasFactory(width, height);
  try {
    const bctx = getCtx(blankCopy, true);
    bctx.drawImage(target as CanvasImageSource, 0, 0);
    for (const { area, image } of args.items) drawItem(ctx, bctx, width, height, area, image, canvasFactory);
  } finally {
    freeCanvas(blankCopy);
  }
}

/**
 * Bos mockup'in uzerine her kutu icin tasarimi (contain + hizalama, perspektif, golge, kirisik) cizer ve JPEG dondurur.
 * Cikti boyutu bos mockup'in kendi boyutu; uzun kenar `maxSide` pikseli gecmez.
 */
export async function composeJpeg(args: {
  blank: DrawableImage;
  items: { area: PrintArea; image: DrawableImage }[];
  maxSide?: number;
  quality?: number;
  /** Etiketler (renk adi, sabit yazilar); renk bos ise renk etiketi cizilmez */
  badges?: { settings: MockupBadges; colorName: string | null };
}): Promise<{ blob: Blob; width: number; height: number }> {
  const { width, height } = outputSize(args.blank.width, args.blank.height, args.maxSide ?? OUTPUT_MAX_SIDE);
  const canvas = makeCanvas(width, height);
  try {
    composeToCanvas(canvas, { blank: args.blank, items: args.items, width, height });
    if (args.badges) drawBadges(getCtx(canvas), width, height, args.badges.settings, args.badges.colorName);
    const blob = await canvasToJpeg(canvas, args.quality ?? JPEG_QUALITY);
    return { blob, width, height };
  } finally {
    freeCanvas(canvas);
  }
}

async function decode(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new Error("Could not decode image. File damaged or unsupported.");
  }
}

/** engine.renderPlan icin tarayici cizicisi: bitmap'ler cizimden sonra serbest birakilir. */
export async function renderJobInBrowser(args: {
  job: RenderJob;
  mockup: PlanMockup;
  blank: Blob;
  designFiles: ReadonlyMap<string, Blob>;
  badges?: MockupBadges;
}): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmaps: ImageBitmap[] = [];
  try {
    const blank = await decode(args.blank);
    bitmaps.push(blank);
    const items: { area: PrintArea; image: DrawableImage }[] = [];
    for (const it of args.job.items) {
      const file = args.designFiles.get(it.driveFileId);
      if (!file) throw new Error("Missing design file.");
      const bmp = await decode(file);
      bitmaps.push(bmp);
      items.push({ area: it.area, image: { source: bmp, width: bmp.width, height: bmp.height } });
    }
    // Renk chart'i mockup'inda birden cok renk var: renk etiketi yok, yalnizca sabit yazilar
    const isChart = /color chart/i.test(args.mockup.garmentType) || /color chart/i.test(args.mockup.viewLabel);
    const badges = args.badges?.enabled ? { settings: args.badges, colorName: isChart ? null : args.job.colorValue } : undefined;
    return await composeJpeg({ blank: { source: blank, width: blank.width, height: blank.height }, items, badges });
  } finally {
    for (const b of bitmaps) b.close();
  }
}
