// Temizlik adimlari (hepsi RGBA uzerinde yerinde): gurultu, leke, delik, erime, sert kenar.
import type { RgbaImage } from "./types";

/** Alfasi `threshold`un altindaki pikselleri tam seffaf yapar. Dondurur: degistirilen piksel sayisi. */
export function removeAlphaNoise(img: RgbaImage, threshold: number): number {
  const { data } = img;
  let n = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 0 && data[i] < threshold) {
      data[i] = 0;
      n++;
    }
  }
  return n;
}

export type Component = { pixels: Int32Array; count: number; touchesBorder: boolean };

/**
 * `on[i] === 1` piksellerinin baglantili bilesenlerini (4 veya 8 komsu) bulur; her biri icin `visit` cagirilir.
 * Yinelemesiz, O(n): her piksel en fazla bir kez kuyruga girer. `component.pixels` her cagrida yeniden kullanilir.
 */
export function forEachComponent(width: number, height: number, on: Uint8Array, connectivity: 4 | 8, visit: (c: Component) => void): void {
  const n = width * height;
  const seen = new Uint8Array(n);
  let queue = new Int32Array(Math.max(1, Math.min(n, 1 << 12)));
  for (let start = 0; start < n; start++) {
    if (!on[start] || seen[start]) continue;
    let head = 0;
    let tail = 0;
    let touches = false;
    seen[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++];
      const x = i % width;
      const y = (i - x) / width;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touches = true;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (connectivity === 4 && dx !== 0 && dy !== 0) continue;
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          const j = yy * width + xx;
          if (!on[j] || seen[j]) continue;
          seen[j] = 1;
          if (tail === queue.length) {
            const bigger = new Int32Array(Math.min(n, queue.length * 2));
            bigger.set(queue);
            queue = bigger;
          }
          queue[tail++] = j;
        }
      }
    }
    visit({ pixels: queue, count: tail, touchesBorder: touches });
  }
}

/** Goruntu boyutuna gore varsayilan en kucuk parca (px): 4000x4000'de 320. */
export function defaultSpeckMin(width: number, height: number): number {
  return Math.max(4, Math.min(2000, Math.round(width * height * 0.00002)));
}

/** Varsayilan "kucuk delik" ust siniri (px): lekenin yarisi kadar. */
export function defaultHoleMax(width: number, height: number): number {
  return Math.max(2, Math.round(defaultSpeckMin(width, height) / 2));
}

export type DespeckleResult = { components: number; pixels: number };

/**
 * Alfasi > 0 olan baglantili (8 komsu) parcalardan `minPx`'ten kucuk olanlari siler.
 * `speckMask` verilirse silinen pikseller 1 olarak isaretlenir (kirmizi kaplama icin).
 */
export function despeckle(img: RgbaImage, minPx: number, speckMask?: Uint8Array): DespeckleResult {
  const { width, height, data } = img;
  const on = new Uint8Array(width * height);
  for (let i = 0; i < on.length; i++) if (data[i * 4 + 3] > 0) on[i] = 1;
  let components = 0;
  let pixels = 0;
  forEachComponent(width, height, on, 8, (c) => {
    if (c.count >= minPx) return;
    components++;
    pixels += c.count;
    for (let k = 0; k < c.count; k++) {
      const i = c.pixels[k];
      data[i * 4 + 3] = 0;
      if (speckMask) speckMask[i] = 1;
    }
  });
  return { components, pixels };
}

/**
 * Goruntu kenarina degmeyen, `maxPx`'ten kucuk seffaf delikleri (4 komsu) tekrar opak yapar
 * (rengi korunur). Dondurur: doldurulan delik sayisi.
 */
export function fillSmallHoles(img: RgbaImage, maxPx: number): number {
  const { width, height, data } = img;
  const on = new Uint8Array(width * height);
  for (let i = 0; i < on.length; i++) if (data[i * 4 + 3] === 0) on[i] = 1;
  let holes = 0;
  forEachComponent(width, height, on, 4, (c) => {
    if (c.touchesBorder || c.count > maxPx) return;
    holes++;
    for (let k = 0; k < c.count; k++) data[c.pixels[k] * 4 + 3] = 255;
  });
  return holes;
}

/** Seffaf piksele (alfa 0) 4 komsu olan piksellerin alfasini `iterations` kez sifirlar. Goruntu siniri opak sayilir. */
export function erodeAlpha(img: RgbaImage, iterations: number): void {
  const { width: w, height: h, data } = img;
  for (let it = 0; it < iterations; it++) {
    const kill: number[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (data[i * 4 + 3] === 0) continue;
        if (
          (x > 0 && data[(i - 1) * 4 + 3] === 0) ||
          (x < w - 1 && data[(i + 1) * 4 + 3] === 0) ||
          (y > 0 && data[(i - w) * 4 + 3] === 0) ||
          (y < h - 1 && data[(i + w) * 4 + 3] === 0)
        ) {
          kill.push(i);
        }
      }
    }
    for (const i of kill) data[i * 4 + 3] = 0;
  }
}

/** Alfayi %50'de ikiliye cevirir (>=128 -> 255, aksi 0). */
export function binarizeAlpha(img: RgbaImage): void {
  const { data } = img;
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] >= 128 ? 255 : 0;
}
