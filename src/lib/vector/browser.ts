// Tarayici tarafi vektor boru hatti (yalnizca istemcide): goruntu okuma, worker ile izleme, PNG/PDF uretimi.
import { PNG_CANVAS, PREMIUM_MAX_BYTES, PREMIUM_MAX_SIDE, fitInside, pdfPageSize, traceSize, type VectorSettings } from "./options";
import { prepareImage, type PrepareInfo, type RawImage } from "./prepare";
import { setPngPhys } from "./png-phys";
import { ensureSvgSize, parseSvgSize } from "./svg";
import type { TraceRequest, TraceResponse } from "./trace.worker";

export type LoadedImage = {
  /** Tam cozunurluklu kaynak (onizleme + premium gonderimi icin) */
  bitmap: ImageBitmap;
  width: number;
  height: number;
};

export async function loadBitmap(blob: Blob): Promise<LoadedImage> {
  const bitmap = await createImageBitmap(blob);
  return { bitmap, width: bitmap.width, height: bitmap.height };
}

function drawScaled(bitmap: ImageBitmap, width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Tuval oluşturulamadı.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  return { canvas, ctx };
}

/** Izleme icin yeniden boyutlandirilmis piksel verisi. */
export function toRawImage(img: LoadedImage, settings: VectorSettings): { raw: RawImage; size: ReturnType<typeof traceSize> } {
  const size = traceSize(img.width, img.height, settings.upscale);
  const { ctx } = drawScaled(img.bitmap, size.width, size.height);
  const data = ctx.getImageData(0, 0, size.width, size.height);
  return { raw: { width: size.width, height: size.height, data: data.data }, size };
}

export type TraceHandle = { promise: Promise<{ svg: string; background: { r: number; g: number; b: number } | null }>; cancel: () => void };

/** Web Worker'da izler. `cancel()` worker'i sonlandirir; promise "iptal" hatasiyla reddedilir. */
export function startTrace(raw: RawImage, settings: VectorSettings, onStage: (stage: "prepare" | "trace" | "finish") => void): TraceHandle {
  const worker = new Worker(new URL("./trace.worker.ts", import.meta.url), { type: "module" });
  let rejectFn: (e: Error) => void = () => undefined;
  const promise = new Promise<{ svg: string; background: { r: number; g: number; b: number } | null }>((resolve, reject) => {
    rejectFn = reject;
    worker.onmessage = (e: MessageEvent<TraceResponse>) => {
      const m = e.data;
      if (m.type === "stage") onStage(m.stage);
      else if (m.type === "done") {
        worker.terminate();
        resolve({ svg: m.svg, background: m.background });
      } else {
        worker.terminate();
        reject(new Error(m.message));
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || "İzleme başarısız."));
    };
  });
  onStage("prepare");
  const buffer = raw.data.buffer as ArrayBuffer;
  const req: TraceRequest = { width: raw.width, height: raw.height, buffer, settings };
  worker.postMessage(req, [buffer]);
  return {
    promise,
    cancel: () => {
      worker.terminate();
      rejectFn(new Error("cancelled"));
    },
  };
}

/** Ucretli motor icin girdi: uzun kenar <= 2048, arka plan istenirse seffaf, 4 MB altinda PNG. */
export async function buildPremiumInput(img: LoadedImage, settings: Pick<VectorSettings, "removeBackground">): Promise<{ blob: Blob; info: PrepareInfo }> {
  let side = Math.min(PREMIUM_MAX_SIDE, Math.max(img.width, img.height));
  for (;;) {
    const s = side / Math.max(img.width, img.height);
    const w = Math.max(1, Math.round(img.width * s));
    const h = Math.max(1, Math.round(img.height * s));
    const { canvas, ctx } = drawScaled(img.bitmap, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const info = prepareImage({ width: w, height: h, data: data.data }, { removeBackground: settings.removeBackground, singleColor: false });
    ctx.putImageData(data, 0, 0);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("Görsel kodlanamadı.");
    if (blob.size <= PREMIUM_MAX_BYTES || side <= 512) return { blob, info };
    side = Math.round(side * 0.75);
  }
}

function svgBlobUrl(svg: string): string {
  return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
}

/** 4000x4000, seffaf, tasarim ortalanir; 300 ppi pHYs yazilir. */
export async function svgToPng(svg: string): Promise<Blob> {
  const size = parseSvgSize(svg);
  if (!size) throw new Error("SVG boyutu okunamadı.");
  const sized = ensureSvgSize(svg, size.width, size.height);
  const url = svgBlobUrl(sized);
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("SVG çizilemedi."));
      image.src = url;
    });
    const fit = fitInside(size.width, size.height);
    const canvas = document.createElement("canvas");
    canvas.width = PNG_CANVAS;
    canvas.height = PNG_CANVAS;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Tuval oluşturulamadı.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, fit.x, fit.y, fit.width, fit.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("PNG oluşturulamadı.");
    const bytes = setPngPhys(new Uint8Array(await blob.arrayBuffer()));
    return new Blob([bytes as BlobPart], { type: "image/png" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Vektor PDF: sayfa = tasarim orani, uzun kenar 13,333 in. */
export async function svgToPdf(svg: string): Promise<Blob> {
  const size = parseSvgSize(svg);
  if (!size) throw new Error("SVG boyutu okunamadı.");
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import("jspdf"), import("svg2pdf.js")]);
  const page = pdfPageSize(size.width, size.height);
  const doc = new jsPDF({ unit: "in", format: [page.width, page.height], orientation: page.width >= page.height ? "landscape" : "portrait", compress: true });
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden";
  host.innerHTML = ensureSvgSize(svg, size.width, size.height);
  document.body.appendChild(host);
  try {
    const el = host.querySelector("svg");
    if (!el) throw new Error("SVG okunamadı.");
    await svg2pdf(el, doc, { x: 0, y: 0, width: page.width, height: page.height });
    return doc.output("blob");
  } finally {
    host.remove();
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
