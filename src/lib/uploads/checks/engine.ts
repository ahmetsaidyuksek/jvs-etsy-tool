// Tarayici gorsel motoru: cozme (createImageBitmap), piksel tarama, kirpma ve SHA-256.
// Hem Web Worker icinde (OffscreenCanvas) hem de yedek olarak ana is parcaciginda calisir; DOM'a bagli degildir
// (OffscreenCanvas yoksa document.createElement("canvas") kullanilir).
import { CHECK_CONFIG } from "./config";
import {
  computeToneStats,
  isEmptyScan,
  marginsOf,
  newAlphaScan,
  scanAlphaBand,
  suggestInkTone,
  transparentShare,
  trimRectOf,
  type Margins,
  type ToneStats,
  type ToneSuggestion,
  type TrimRect,
} from "./pixels";

export type AnalyzeResult =
  | {
      ok: true;
      width: number;
      height: number;
      tone: ToneStats;
      suggestion: ToneSuggestion;
      transparentShare: number;
      empty: boolean;
      margins: Margins | null;
      /** Kenar boşlukları eşiği aştıysa kırpma dikdörtgeni (yalnızca öneri; kırpma ayrıca yapılır) */
      trimRect: TrimRect | null;
    }
  | { ok: false; error: string };

export type FinalResult = {
  /** Kırpılmış PNG; kırpma yoksa null (özgün dosya aynen yüklenir) */
  blob: Blob | null;
  size: number;
  /** SHA-256 (küçük harf hex); Web Crypto yoksa null */
  hash: string | null;
};

type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;

function makeCanvas(width: number, height: number): { canvas: AnyCanvas; ctx: Ctx2D } {
  let canvas: AnyCanvas;
  if (typeof OffscreenCanvas !== "undefined") canvas = new OffscreenCanvas(width, height);
  else {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as Ctx2D | null;
  if (!ctx) throw new Error("Cannot access canvas.");
  return { canvas, ctx };
}

async function canvasToPng(canvas: AnyCanvas): Promise<Blob> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG creation failed."))), "image/png");
  });
}

/** Şerit başına en fazla bu kadar piksel okunur (bellek tepesini sınırlar). */
const BAND_PIXELS = 2_000_000;

export async function analyzeImage(file: Blob): Promise<AnalyzeResult> {
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    if (width === 0 || height === 0) return { ok: false, error: "Cannot decode image." };

    // 1) Tam çözünürlükte alfa taraması (şeffaflık oranı + sınır kutusu), şerit şerit.
    const full = makeCanvas(width, height);
    full.ctx.drawImage(bitmap, 0, 0);
    const scan = newAlphaScan(width, height);
    const rows = Math.max(1, Math.floor(BAND_PIXELS / width));
    for (let y = 0; y < height; y += rows) {
      const h = Math.min(rows, height - y);
      scanAlphaBand(scan, full.ctx.getImageData(0, y, width, h).data, y);
    }
    full.canvas.width = 1; // Büyük tuvalin belleğini hemen bırak.
    full.canvas.height = 1;

    // 2) Ton analizi: ~512 px'e küçültülmüş kopya.
    const scale = Math.min(1, CHECK_CONFIG.toneAnalysisSize / Math.max(width, height));
    const sw = Math.max(1, Math.round(width * scale));
    const sh = Math.max(1, Math.round(height * scale));
    const small = makeCanvas(sw, sh);
    small.ctx.imageSmoothingQuality = "high";
    small.ctx.drawImage(bitmap, 0, 0, sw, sh);
    const tone = computeToneStats(small.ctx.getImageData(0, 0, sw, sh).data);

    return {
      ok: true,
      width,
      height,
      tone,
      suggestion: suggestInkTone(tone),
      transparentShare: transparentShare(scan),
      empty: isEmptyScan(scan),
      margins: marginsOf(scan),
      trimRect: trimRectOf(scan),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Cannot decode image." };
  } finally {
    bitmap?.close();
  }
}

export async function sha256Hex(data: Blob): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest("SHA-256", await data.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Yüklenecek son baytları üretir: `trim` verilirse tam çözünürlükte o bölge PNG olarak dışa aktarılır, yoksa özgün dosya
 * kullanılır. Özet (SHA-256) her durumda yüklenecek baytlar üzerinden hesaplanır.
 */
export async function finalizeImage(file: Blob, trim: TrimRect | null): Promise<FinalResult> {
  if (!trim) return { blob: null, size: file.size, hash: await sha256Hex(file) };
  const bitmap = await createImageBitmap(file);
  try {
    const { canvas, ctx } = makeCanvas(trim.width, trim.height);
    ctx.drawImage(bitmap, trim.x, trim.y, trim.width, trim.height, 0, 0, trim.width, trim.height);
    const blob = await canvasToPng(canvas);
    canvas.width = 1;
    canvas.height = 1;
    return { blob, size: blob.size, hash: await sha256Hex(blob) };
  } finally {
    bitmap.close();
  }
}
