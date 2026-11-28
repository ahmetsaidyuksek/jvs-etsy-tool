// Piksel temizleme hatti (Web Worker): tam cozunurluklu RGBA uzerinde calisir.
import { cleanImage, NeedsMaskError, type AiMask } from "./pipeline";
import type { CleanSettings, CleanStats, Detection } from "./types";

export type CleanRequest = {
  width: number;
  height: number;
  buffer: ArrayBuffer;
  settings: CleanSettings;
  mask: { buffer: ArrayBuffer; width: number; height: number } | null;
};
export type CleanResponse =
  | {
      type: "done";
      width: number;
      height: number;
      buffer: ArrayBuffer;
      stats: CleanStats;
      detection: Detection;
      /** En fazla 2048 kenarli, orijinale oranli leke maskesi (1 = leke); yoksa null. */
      speck: { buffer: ArrayBuffer; width: number; height: number } | null;
    }
  | { type: "needs-mask" }
  | { type: "error"; message: string };

/** Leke maskesini (orijinal boyut) en fazla `max` kenara max-pool ile kucultur. */
function downsampleMask(mask: Uint8Array, w: number, h: number, max: number): { data: Uint8Array; width: number; height: number } {
  const step = Math.max(1, Math.ceil(Math.max(w, h) / max));
  const ow = Math.ceil(w / step);
  const oh = Math.ceil(h / step);
  const out = new Uint8Array(ow * oh);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    const orow = Math.floor(y / step) * ow;
    for (let x = 0; x < w; x++) if (mask[row + x]) out[orow + Math.floor(x / step)] = 1;
  }
  return { data: out, width: ow, height: oh };
}

self.onmessage = (e: MessageEvent<CleanRequest>) => {
  const post = (m: CleanResponse, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);
  try {
    const { width, height, buffer, settings, mask } = e.data;
    const aiMask: AiMask | null = mask ? { data: new Uint8Array(mask.buffer), width: mask.width, height: mask.height } : null;
    const r = cleanImage({ width, height, data: new Uint8ClampedArray(buffer) }, settings, aiMask);
    let speck: Extract<CleanResponse, { type: "done" }>["speck"] = null;
    if (r.speckMask && r.stats.specksRemoved > 0) {
      const d = downsampleMask(r.speckMask, width, height, 2048);
      speck = { buffer: d.data.buffer as ArrayBuffer, width: d.width, height: d.height };
    }
    const out = r.image.data.buffer as ArrayBuffer;
    post({ type: "done", width: r.image.width, height: r.image.height, buffer: out, stats: r.stats, detection: r.detection, speck }, speck ? [out, speck.buffer] : [out]);
  } catch (err) {
    if (err instanceof NeedsMaskError) post({ type: "needs-mask" });
    else post({ type: "error", message: err instanceof Error ? err.message : "İşlem başarısız." });
  }
};
