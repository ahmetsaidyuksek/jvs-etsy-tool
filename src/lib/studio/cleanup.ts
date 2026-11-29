// Uretilen tasarimin temizligi: SAF (istemcide calisir; I/O yok).
// 1) Duz zeminin renk anahtariyla kaldirilmasi (yumusak kenar + renk ayristirma), 2) leke/gurultu adacik temizligi,
// 3) bosluk kirpma (imgtrim). Pikseller kopya uzerinde degisir; kaynak goruntu degismez.
import { trimImage, type RgbaImage } from "@/lib/imgtrim/trim";

export type CleanupSettings = {
  /** Anahtar renk (zemin); null = kenarlardan otomatik bulunur */
  key: [number, number, number] | null;
  /** Bu RGB uzakligindan yakin pikseller tamamen seffaf (0-441) */
  tolerance: number;
  /** tolerance .. tolerance+feather araligi yari seffaf (yumusak kenar) */
  feather: number;
  /** Yalnizca kenarlardan baglanan zemin kaldirilir (tasarim icindeki zemin rengini korur) */
  outerOnly: boolean;
  /** Bu pikselden kucuk opak adaciklar (leke, gurultu) silinir; 0 = kapali */
  minSpeckArea: number;
  /** Kaldirmadan sonra bosluk kirpilsin */
  trim: boolean;
  /** Zemin kaldirilmasin (gorsel zaten seffaf ise) */
  skipKey: boolean;
};

export const DEFAULT_CLEANUP: CleanupSettings = { key: null, tolerance: 38, feather: 40, outerOnly: false, minSpeckArea: 24, trim: true, skipKey: false };

export type CleanupReport = { keyed: number; specks: number; specksPixels: number; width: number; height: number; trimmed: boolean };

const dist = (d: Uint8ClampedArray, i: number, k: readonly number[]) => Math.hypot(d[i] - k[0], d[i + 1] - k[1], d[i + 2] - k[2]);

/** Kenar piksellerinin en sik (16'lik kovalara yuvarlanmis) rengi. */
export function detectKey(img: RgbaImage): [number, number, number] {
  const { width: w, height: h, data } = img;
  const counts = new Map<number, { n: number; r: number; g: number; b: number }>();
  const add = (p: number) => {
    const i = p * 4;
    if (data[i + 3] < 200) return;
    const q = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const c = counts.get(q) ?? { n: 0, r: 0, g: 0, b: 0 };
    c.n++;
    c.r += data[i];
    c.g += data[i + 1];
    c.b += data[i + 2];
    counts.set(q, c);
  };
  for (let x = 0; x < w; x++) {
    add(x);
    add((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    add(y * w);
    add(y * w + w - 1);
  }
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  if (!best) return [255, 255, 255];
  return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
}

/** Gorsel zaten seffaf mi (kenarlarin cogu seffaf)? */
export function isMostlyTransparent(img: RgbaImage): boolean {
  const { width: w, height: h, data } = img;
  let t = 0;
  let n = 0;
  for (let x = 0; x < w; x += 4) {
    n += 2;
    if (data[x * 4 + 3] < 20) t++;
    if (data[((h - 1) * w + x) * 4 + 3] < 20) t++;
  }
  return n > 0 && t / n > 0.6;
}

/** Zemin rengini seffaflastirir. Yari seffaf kenarlarda zemin rengi pikselden ayrilir (hale kalmaz). Doner: seffaflasan piksel sayisi. */
export function keyOut(img: RgbaImage, key: readonly number[], tolerance: number, feather: number, outerOnly: boolean): number {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const hi = tolerance + Math.max(1, feather);
  let candidate: Uint8Array | null = null;
  if (outerOnly) {
    // Kenarlardan baslayip zemine yakin piksellerde ilerleyen taskin doldurma
    candidate = new Uint8Array(n);
    const queue = new Int32Array(n);
    let head = 0;
    let tail = 0;
    const push = (p: number) => {
      if (candidate![p] || dist(data, p * 4, key) >= hi) return;
      candidate![p] = 1;
      queue[tail++] = p;
    };
    for (let x = 0; x < w; x++) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      push(y * w);
      push(y * w + w - 1);
    }
    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      if (x > 0) push(p - 1);
      if (x < w - 1) push(p + 1);
      if (p >= w) push(p - w);
      if (p < n - w) push(p + w);
    }
  }
  let keyed = 0;
  for (let p = 0; p < n; p++) {
    if (candidate && !candidate[p]) continue;
    const i = p * 4;
    if (data[i + 3] === 0) continue;
    const d = dist(data, i, key);
    if (d < tolerance) {
      data[i + 3] = 0;
      keyed++;
    } else if (d < hi) {
      const a = (d - tolerance) / (hi - tolerance);
      // Renk ayristirma: gozlenen = a*on + (1-a)*zemin  =>  on = (gozlenen - (1-a)*zemin) / a
      for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.round((data[i + c] - (1 - a) * key[c]) / a)));
      data[i + 3] = Math.round(data[i + 3] * a);
    }
  }
  return keyed;
}

/** `minArea`'dan kucuk opak adaciklari (4-baglantili) siler. Doner: silinen adacik ve piksel sayisi. */
export function removeSpecks(img: RgbaImage, minArea: number, alphaThreshold = 24): { specks: number; pixels: number } {
  if (minArea <= 0) return { specks: 0, pixels: 0 };
  const { width: w, height: h, data } = img;
  const n = w * h;
  const seen = new Uint8Array(n);
  const queue = new Int32Array(n);
  let specks = 0;
  let pixels = 0;
  for (let s = 0; s < n; s++) {
    if (seen[s] || data[s * 4 + 3] <= alphaThreshold) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = s;
    seen[s] = 1;
    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1];
      for (const q of nb) {
        if (q < 0 || seen[q] || data[q * 4 + 3] <= alphaThreshold) continue;
        seen[q] = 1;
        queue[tail++] = q;
      }
      // Buyuk bilesenlerde erken cik: kuyruk zaten minArea'yi asti
      if (tail >= minArea) break;
    }
    if (tail < minArea) {
      specks++;
      pixels += tail;
      for (let k = 0; k < tail; k++) data[queue[k] * 4 + 3] = 0;
    } else {
      // Bileseni tamamen isaretle (erken cikista kalan komsular): kalanini tara
      while (head < tail) {
        const p = queue[head++];
        const x = p % w;
        const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1];
        for (const q of nb) {
          if (q < 0 || seen[q] || data[q * 4 + 3] <= alphaThreshold) continue;
          seen[q] = 1;
          queue[tail++] = q;
        }
      }
    }
  }
  return { specks, pixels };
}

/** Tum temizlik: zemin kaldirma -> leke silme -> kirpma. Kaynak degismez; yeni goruntu doner. */
export function cleanupImage(src: RgbaImage, s: CleanupSettings): { image: RgbaImage; report: CleanupReport } {
  const img: RgbaImage = { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) };
  let keyed = 0;
  if (!s.skipKey && !isMostlyTransparent(img)) keyed = keyOut(img, s.key ?? detectKey(img), s.tolerance, s.feather, s.outerOnly);
  const sp = removeSpecks(img, s.minSpeckArea);
  if (!s.trim) return { image: img, report: { keyed, specks: sp.specks, specksPixels: sp.pixels, width: img.width, height: img.height, trimmed: false } };
  const t = trimImage(img, { mode: "alpha", alphaThreshold: 8, tolerance: 10 });
  return { image: t.image, report: { keyed, specks: sp.specks, specksPixels: sp.pixels, width: t.image.width, height: t.image.height, trimmed: t.image.width !== img.width || t.image.height !== img.height } };
}
