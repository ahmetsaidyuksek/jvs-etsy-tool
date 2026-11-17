// Mockup cizimi: canvas (yalnizca tarayici). Bos mockup + baski kutularina yerlestirilen tasarimlar -> JPEG.
import { placeDesign, type PrintArea } from "./geometry";
import { JPEG_QUALITY, OUTPUT_MAX_SIDE, outputSize, type PlanMockup, type RenderJob } from "./plan";

export type DrawableImage = { source: CanvasImageSource; width: number; height: number };

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

function canvasToJpeg(canvas: AnyCanvas, quality: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== "undefined" && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type: "image/jpeg", quality });
  }
  return new Promise((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob((b) => (b ? resolve(b) : reject(new Error("JPEG oluşturulamadı."))), "image/jpeg", quality);
  });
}

/**
 * Bos mockup'in uzerine her kutu icin tasarimi (contain + hizalama) cizer ve JPEG dondurur.
 * Cikti boyutu bos mockup'in kendi boyutu; uzun kenar `maxSide` pikseli gecmez.
 */
export async function composeJpeg(args: {
  blank: DrawableImage;
  items: { area: PrintArea; image: DrawableImage }[];
  maxSide?: number;
  quality?: number;
}): Promise<{ blob: Blob; width: number; height: number }> {
  const { width, height } = outputSize(args.blank.width, args.blank.height, args.maxSide ?? OUTPUT_MAX_SIDE);
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new Error("Canvas kullanılamıyor.");
  try {
    // Seffaf PNG mockup'lar JPEG'de siyah olmasin.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(args.blank.source, 0, 0, width, height);
    for (const { area, image } of args.items) {
      const r = placeDesign(area, width, height, image.width, image.height, area.align);
      if (r.w > 0 && r.h > 0) ctx.drawImage(image.source, r.x, r.y, r.w, r.h);
    }
    const blob = await canvasToJpeg(canvas, args.quality ?? JPEG_QUALITY);
    return { blob, width, height };
  } finally {
    canvas.width = 0; // bellegi hemen birak
    canvas.height = 0;
  }
}

async function decode(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new Error("Görsel çözümlenemedi (dosya bozuk ya da desteklenmeyen biçim).");
  }
}

/** engine.renderPlan icin tarayici cizicisi: bitmap'ler cizimden sonra serbest birakilir. */
export async function renderJobInBrowser(args: {
  job: RenderJob;
  mockup: PlanMockup;
  blank: Blob;
  designFiles: ReadonlyMap<string, Blob>;
}): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmaps: ImageBitmap[] = [];
  try {
    const blank = await decode(args.blank);
    bitmaps.push(blank);
    const items: { area: PrintArea; image: DrawableImage }[] = [];
    for (const it of args.job.items) {
      const file = args.designFiles.get(it.driveFileId);
      if (!file) throw new Error("Tasarım dosyası eksik.");
      const bmp = await decode(file);
      bitmaps.push(bmp);
      items.push({ area: it.area, image: { source: bmp, width: bmp.width, height: bmp.height } });
    }
    return await composeJpeg({ blank: { source: blank, width: blank.width, height: blank.height }, items });
  } finally {
    for (const b of bitmaps) b.close();
  }
}
