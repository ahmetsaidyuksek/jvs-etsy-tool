// Tarayici tarafi: gorsel okuma, worker cagrilari, PNG kodlama (300 ppi), indirme ve ZIP (yalnizca istemcide).
import type { CleanRequest, CleanResponse } from "./clean.worker";
import { MODEL_SIZE } from "./mask";
import { setPngPhys } from "./png-phys";
import type { AiMask } from "./pipeline";
import type { SegmentRequest, SegmentResponse } from "./segment.worker";
import type { CleanSettings, RgbaImage } from "./types";

export async function decodeImage(blob: Blob): Promise<RgbaImage> {
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Tuval oluşturulamadı.");
    ctx.drawImage(bitmap, 0, 0);
    const d = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return { width: d.width, height: d.height, data: d.data };
  } finally {
    bitmap.close();
  }
}

function toCanvas(img: RgbaImage): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tuval oluşturulamadı.");
  ctx.putImageData(new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0);
  return canvas;
}

/** Sonuc PNG'si: 300 ppi (pHYs) yazilir; goruntu boyutu degismez. */
export async function encodePng(img: RgbaImage): Promise<Blob> {
  const canvas = toCanvas(img);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("PNG oluşturulamadı.");
  const bytes = setPngPhys(new Uint8Array(await blob.arrayBuffer()));
  return new Blob([bytes as BlobPart], { type: "image/png" });
}

export type CleanOutput = Extract<CleanResponse, { type: "done" }>;
export type CleanHandle = { promise: Promise<CleanOutput | "needs-mask">; cancel: () => void };

export function runClean(img: RgbaImage, settings: CleanSettings, mask: AiMask | null): CleanHandle {
  const worker = new Worker(new URL("./clean.worker.ts", import.meta.url), { type: "module" });
  let rejectFn: (e: Error) => void = () => undefined;
  const promise = new Promise<CleanOutput | "needs-mask">((resolve, reject) => {
    rejectFn = reject;
    worker.onmessage = (e: MessageEvent<CleanResponse>) => {
      worker.terminate();
      if (e.data.type === "done") resolve(e.data);
      else if (e.data.type === "needs-mask") resolve("needs-mask");
      else reject(new Error(e.data.message));
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || "İşlem başarısız."));
    };
  });
  const copy = img.data.slice().buffer as ArrayBuffer;
  const maskCopy = mask ? mask.data.slice().buffer : null;
  const req: CleanRequest = { width: img.width, height: img.height, buffer: copy, settings, mask: mask && maskCopy ? { buffer: maskCopy as ArrayBuffer, width: mask.width, height: mask.height } : null };
  worker.postMessage(req, maskCopy ? [copy, maskCopy as ArrayBuffer] : [copy]);
  return {
    promise,
    cancel: () => {
      worker.terminate();
      rejectFn(new Error("cancelled"));
    },
  };
}

export function hasWebGpu(): boolean {
  return typeof navigator !== "undefined" && "gpu" in navigator;
}

export type SegmentProgress = { phase: "download" | "load" | "infer"; device?: "webgpu" | "wasm"; loaded?: number; total?: number };

let segmentWorker: Worker | null = null;

/** Yapay zeka maskesi (1024x1024, 0-255). Model bir kez yuklenir; worker sonraki cagrilarda yeniden kullanilir. */
export function runSegment(img: RgbaImage, onProgress: (p: SegmentProgress) => void): Promise<AiMask> {
  // Kucultme: tam goruntu -> 1024x1024 (oran korunmaz; BiRefNet ayni sekilde calisir)
  const small = document.createElement("canvas");
  small.width = MODEL_SIZE;
  small.height = MODEL_SIZE;
  const sctx = small.getContext("2d", { willReadFrequently: true });
  if (!sctx) return Promise.reject(new Error("Tuval oluşturulamadı."));
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(toCanvas(img), 0, 0, MODEL_SIZE, MODEL_SIZE);
  const rgba = sctx.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE).data.slice().buffer as ArrayBuffer;

  if (!segmentWorker) segmentWorker = new Worker(new URL("./segment.worker.ts", import.meta.url), { type: "module" });
  const worker = segmentWorker;
  return new Promise<AiMask>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<SegmentResponse>) => {
      const m = e.data;
      if (m.type === "progress") onProgress({ phase: "download", loaded: m.loaded, total: m.total });
      else if (m.type === "stage") onProgress({ phase: m.stage === "load" ? "load" : "infer", device: m.device });
      else if (m.type === "mask") resolve({ data: new Uint8Array(m.mask), width: m.size, height: m.size });
      else reject(new Error(m.message));
    };
    worker.onerror = (e) => {
      stopSegment();
      reject(new Error(e.message || "Model çalıştırılamadı."));
    };
    const req: SegmentRequest = { type: "segment", rgba, useGpu: hasWebGpu() };
    worker.postMessage(req, [rgba]);
  });
}

/** Model worker'ini sonlandirir (iptal ya da sayfadan ayrilma). Model onbellekte kaldigi icin tekrar indirilmez. */
export function stopSegment(): void {
  segmentWorker?.terminate();
  segmentWorker = null;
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

/** PNG'leri ZIP'ler (sikistirma yok; PNG zaten sikisik). */
export async function zipBlobs(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const { zipSync } = await import("fflate");
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.name] = new Uint8Array(await f.blob.arrayBuffer());
  const zipped = zipSync(entries, { level: 0 });
  return new Blob([zipped.buffer as ArrayBuffer], { type: "application/zip" });
}
