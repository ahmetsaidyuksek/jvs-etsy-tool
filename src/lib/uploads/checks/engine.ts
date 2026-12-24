// Tarayici gorsel motoru: cozme (createImageBitmap), piksel tarama ve SHA-256.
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
  type Margins,
  type ToneStats,
  type ToneSuggestion,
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

    }
  | { ok: false; error: string };

export type FinalResult = {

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

// Hash and retain the original upload bytes; never modify the image.
export async function finalizeImage(file: Blob): Promise<FinalResult> {
  return {size:file.size,hash:await sha256Hex(file)};
}
