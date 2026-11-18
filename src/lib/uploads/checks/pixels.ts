// Saf piksel analizi (RGBA bayt dizileri uzerinde; Node'da test edilebilir).
import { CHECK_CONFIG } from "./config";
import type { InkTone } from "@/lib/profiles/types";

export type ToneStats = {
  /** Sayılan (alfa >= eşik) piksel sayısı */
  count: number;
  mean: number;
  median: number;
  /** Açık piksel oranı (L > lightAbove) */
  lightShare: number;
  /** Koyu piksel oranı (L < darkBelow) */
  darkShare: number;
};

export type ToneSuggestion = { tone: InkTone; confidence: "high" | "low" };

const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Görünür piksellerin parlaklık dağılımı (histogram tabanlı). */
export function computeToneStats(rgba: Uint8ClampedArray | Uint8Array, alphaMin: number = CHECK_CONFIG.toneAlphaMin): ToneStats {
  const hist = new Uint32Array(256);
  let count = 0;
  let sum = 0;
  let light = 0;
  let dark = 0;
  const { lightAbove, darkBelow } = CHECK_CONFIG.tone;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < alphaMin) continue;
    const l = lum(rgba[i], rgba[i + 1], rgba[i + 2]);
    hist[Math.min(255, Math.round(l * 255))]++;
    sum += l;
    count++;
    if (l > lightAbove) light++;
    else if (l < darkBelow) dark++;
  }
  if (count === 0) return { count: 0, mean: 0, median: 0, lightShare: 0, darkShare: 0 };
  let acc = 0;
  let medianBin = 0;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= count / 2) {
      medianBin = b;
      break;
    }
  }
  return { count, mean: sum / count, median: medianBin / 255, lightShare: light / count, darkShare: dark / count };
}

/**
 * Mürekkep tonu önerisi. Açık baskın tasarım = açık mürekkep ("light", koyu tişört için);
 * koyu baskın tasarım = koyu mürekkep ("dark", açık tişört için); aksi halde "any" (düşük güven).
 */
export function suggestInkTone(stats: ToneStats): ToneSuggestion {
  const { lightAbove, darkBelow, minorShareMax } = CHECK_CONFIG.tone;
  if (stats.count === 0) return { tone: "any", confidence: "low" };
  if (stats.median > lightAbove && stats.darkShare < minorShareMax) return { tone: "light", confidence: "high" };
  if (stats.median < darkBelow && stats.lightShare < minorShareMax) return { tone: "dark", confidence: "high" };
  return { tone: "any", confidence: "low" };
}

export type AlphaScan = {
  width: number;
  height: number;
  /** Alfa >= transparentAlphaBelow olan piksellerin sınır kutusu (yoksa minX > maxX) */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** Alfa < transparentAlphaBelow piksel sayısı */
  transparent: number;
  /** Alfa >= transparentAlphaBelow piksel sayısı */
  visible: number;
};

export function newAlphaScan(width: number, height: number): AlphaScan {
  return { width, height, minX: width, minY: height, maxX: -1, maxY: -1, transparent: 0, visible: 0 };
}

/** Görüntünün `rowStart`'tan başlayan yatay şeridini taramaya ekler (bellek için şerit şerit okunabilir). */
export function scanAlphaBand(scan: AlphaScan, rgba: Uint8ClampedArray | Uint8Array, rowStart: number): void {
  const { width } = scan;
  const rows = Math.floor(rgba.length / 4 / width);
  const lim = CHECK_CONFIG.transparentAlphaBelow;
  for (let y = 0; y < rows; y++) {
    const gy = rowStart + y;
    let rowMin = -1;
    let rowMax = -1;
    const base = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (rgba[base + x * 4 + 3] >= lim) {
        if (rowMin < 0) rowMin = x;
        rowMax = x;
        scan.visible++;
      } else {
        scan.transparent++;
      }
    }
    if (rowMin >= 0) {
      if (rowMin < scan.minX) scan.minX = rowMin;
      if (rowMax > scan.maxX) scan.maxX = rowMax;
      if (gy < scan.minY) scan.minY = gy;
      if (gy > scan.maxY) scan.maxY = gy;
    }
  }
}

export function alphaScanOf(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): AlphaScan {
  const scan = newAlphaScan(width, height);
  scanAlphaBand(scan, rgba, 0);
  return scan;
}

export const isEmptyScan = (s: AlphaScan) => s.visible === 0;
export const transparentShare = (s: AlphaScan) => {
  const total = s.width * s.height;
  return total === 0 ? 0 : s.transparent / total;
};

export type TrimRect = { x: number; y: number; width: number; height: number };
export type Margins = { left: number; top: number; right: number; bottom: number };

/** Kenar boşlukları (piksel). Boş görüntüde null. */
export function marginsOf(s: AlphaScan): Margins | null {
  if (isEmptyScan(s)) return null;
  return { left: s.minX, top: s.minY, right: s.width - 1 - s.maxX, bottom: s.height - 1 - s.maxY };
}

/**
 * Herhangi bir kenarda boşluk oranı (o eksenin boyutuna göre) eşikten büyükse kırpma dikdörtgenini döndürür; değilse null.
 */
export function trimRectOf(s: AlphaScan, ratio: number = CHECK_CONFIG.trimMarginRatio): TrimRect | null {
  const m = marginsOf(s);
  if (!m) return null;
  const over = m.left > s.width * ratio || m.right > s.width * ratio || m.top > s.height * ratio || m.bottom > s.height * ratio;
  if (!over) return null;
  return { x: s.minX, y: s.minY, width: s.maxX - s.minX + 1, height: s.maxY - s.minY + 1 };
}
