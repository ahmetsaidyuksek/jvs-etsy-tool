// Gercekcilik: saf sayisal parcalar (DOM yok). Golge/isik, kirisik (displacement) ve mesh uretimi.
// render.ts bunlari Canvas ile birlestirir. Parlaklik degerleri 0..1 (Float32Array), RGBA Uint8ClampedArray.
import { applyHomography, computeHomography, type Point, type Quad } from "./geometry";

/** Golge carpani g icin sinirlar. */
export const SHADE_MIN = 0.25;
export const SHADE_MAX = 1.6;
/** warp=1 iken en fazla ofset: kutunun kisa kenarinin bu orani (piksel). */
export const WARP_MAX_FRACTION = 0.012;
/** Kirisik haritasi bulaniklik yaricapi: kisa kenarin orani (en az 3 px). */
export const WARP_BLUR_FRACTION = 0.015;
/** Robust gradyan normalizasyonu icin yuzdelik (0..1). */
export const GRADIENT_PERCENTILE = 0.98;
/** Duz (kirissiz) kumasta gurultuyu buyutmemek icin gradyan tabani (parlaklik/piksel). */
export const GRADIENT_FLOOR = 5e-4;

/** Rec.709 parlaklik (0..1). */
export function luminanceFromRgba(rgba: Uint8ClampedArray | Uint8Array, out?: Float32Array): Float32Array {
  const n = rgba.length >> 2;
  const lum = out && out.length >= n ? out : new Float32Array(n);
  const k = 1 / 255;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    lum[i] = (0.2126 * rgba[j] + 0.7152 * rgba[j + 1] + 0.0722 * rgba[j + 2]) * k;
  }
  return lum;
}

/** Tek yonlu (yatay) kutu bulanikligi, kenarlar kenar pikseline sabitlenir. src -> dst. */
function blurRow(src: Float32Array, dst: Float32Array, w: number, h: number, r: number): void {
  const win = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[o + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      dst[o + x] = sum / win;
      const add = Math.min(w - 1, x + r + 1);
      const sub = Math.max(0, x - r);
      sum += src[o + add] - src[o + sub];
    }
  }
}

/** Dikey kutu bulanikligi (satir-sirali, onbellek dostu: tum sutunlar birlikte). */
function blurCol(src: Float32Array, dst: Float32Array, w: number, h: number, r: number): void {
  const win = 2 * r + 1;
  const sums = new Float64Array(w);
  for (let k = -r; k <= r; k++) {
    const o = Math.min(h - 1, Math.max(0, k)) * w;
    for (let x = 0; x < w; x++) sums[x] += src[o + x];
  }
  for (let y = 0; y < h; y++) {
    const o = y * w;
    const oa = Math.min(h - 1, y + r + 1) * w;
    const os = Math.max(0, y - r) * w;
    for (let x = 0; x < w; x++) {
      dst[o + x] = sums[x] / win;
      sums[x] += src[oa + x] - src[os + x];
    }
  }
}

/** Ayrilabilir kutu bulaniklik, `passes` kez (2-3 ~ gauss). Yeni dizi dondurur; radius<=0 ise kopya. */
export function boxBlur(src: Float32Array, w: number, h: number, radius: number, passes = 3): Float32Array {
  const cur = Float32Array.from(src);
  const r = Math.floor(radius);
  if (!(r > 0) || w < 1 || h < 1) return cur;
  const tmp = new Float32Array(src.length);
  for (let p = 0; p < passes; p++) {
    blurRow(cur, tmp, w, h, r);
    blurCol(tmp, cur, w, h, r);
  }
  return cur;
}

/** Tasarim alfasi agirlikli ortalama parlaklik. Alfa toplami 0 ise 0. */
export function weightedMean(lum: Float32Array, rgba: Uint8ClampedArray | Uint8Array): number {
  let s = 0;
  let wsum = 0;
  for (let i = 0, j = 3; i < lum.length; i++, j += 4) {
    const a = rgba[j];
    if (a === 0) continue;
    s += lum[i] * a;
    wsum += a;
  }
  return wsum > 0 ? s / wsum : 0;
}

/**
 * Golge: f = L / max(M, 1e-3); g = clamp(1 + shading*(f-1), 0.25, 1.6); rgb *= g (yerinde). Alfa degismez.
 * `lum` rgba ile ayni piksel sayisinda ve hizali olmali. shading=0 -> dokunmaz.
 */
export function applyShading(rgba: Uint8ClampedArray, lum: Float32Array, mean: number, shading: number): void {
  if (!(shading > 0)) return;
  const inv = 1 / Math.max(mean, 1e-3);
  const n = lum.length;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    if (rgba[j + 3] === 0) continue;
    let g = 1 + shading * (lum[i] * inv - 1);
    if (g < SHADE_MIN) g = SHADE_MIN;
    else if (g > SHADE_MAX) g = SHADE_MAX;
    rgba[j] *= g; // Uint8ClampedArray: yuvarlar ve kirpar
    rgba[j + 1] *= g;
    rgba[j + 2] *= g;
  }
}

/** Bilinear ornekleme (kenarlara sabitlenir). */
export function sampleBilinear(map: Float32Array, w: number, h: number, x: number, y: number): number {
  const fx = Math.min(w - 1, Math.max(0, x));
  const fy = Math.min(h - 1, Math.max(0, y));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const a = map[y0 * w + x0] * (1 - tx) + map[y0 * w + x1] * tx;
  const b = map[y1 * w + x0] * (1 - tx) + map[y1 * w + x1] * tx;
  return a * (1 - ty) + b * ty;
}

/** Orta fark gradyani (parlaklik/piksel). `step` piksel yari-aralik. */
export function gradientAt(map: Float32Array, w: number, h: number, x: number, y: number, step = 1): Point {
  return {
    x: (sampleBilinear(map, w, h, x + step, y) - sampleBilinear(map, w, h, x - step, y)) / (2 * step),
    y: (sampleBilinear(map, w, h, x, y + step) - sampleBilinear(map, w, h, x, y - step)) / (2 * step),
  };
}

/**
 * Robust azami gradyan buyuklugu: [x0,x1)x[y0,y1) dikdortgeninde (seyrek orneklenir, <= ~40k nokta)
 * GRADIENT_PERCENTILE yuzdeligi (histogramla), en az GRADIENT_FLOOR.
 */
export function robustGradientMax(
  map: Float32Array,
  w: number,
  h: number,
  rect: { x0: number; y0: number; x1: number; y1: number },
  step = 1,
): number {
  const x0 = Math.max(0, Math.floor(rect.x0));
  const y0 = Math.max(0, Math.floor(rect.y0));
  const x1 = Math.min(w, Math.ceil(rect.x1));
  const y1 = Math.min(h, Math.ceil(rect.y1));
  const area = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  if (area === 0) return GRADIENT_FLOOR;
  const stride = Math.max(1, Math.floor(Math.sqrt(area / 40000)));
  const mags: number[] = [];
  let top = 0;
  for (let y = y0; y < y1; y += stride) {
    for (let x = x0; x < x1; x += stride) {
      const g = gradientAt(map, w, h, x, y, step);
      const m = Math.hypot(g.x, g.y);
      mags.push(m);
      if (m > top) top = m;
    }
  }
  if (!(top > 0)) return GRADIENT_FLOOR;
  const bins = 1024;
  const hist = new Uint32Array(bins);
  for (const m of mags) hist[Math.min(bins - 1, Math.floor((m / top) * bins))]++;
  const target = mags.length * GRADIENT_PERCENTILE;
  let acc = 0;
  let value = top;
  for (let b = 0; b < bins; b++) {
    acc += hist[b];
    if (acc >= target) {
      value = ((b + 1) / bins) * top;
      break;
    }
  }
  return Math.max(GRADIENT_FLOOR, value);
}

/**
 * Kirisik ofseti: d = gradient(bulanik parlaklik) * scale, buyukluk <= maxMag'e kirpilir.
 * scale = warp * maxPx / robustGradientMax; maxMag = warp * maxPx; maxPx = WARP_MAX_FRACTION * kisa kenar.
 * warp=0 -> scale=0 -> sifir ofset. Dondurulen deger piksel ofsetidir (parlak yone dogru).
 */
export function sampleDisplacement(
  blurred: Float32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  scale: number,
  maxMag: number,
  step = 1,
): Point {
  if (!(scale > 0) || !(maxMag > 0)) return { x: 0, y: 0 };
  const g = gradientAt(blurred, w, h, x, y, step);
  let dx = g.x * scale;
  let dy = g.y * scale;
  const m = Math.hypot(dx, dy);
  if (m > maxMag) {
    dx *= maxMag / m;
    dy *= maxMag / m;
  }
  return { x: dx, y: dy };
}

export type Mesh = {
  /** Hedef (piksel) tepe konumlari, (n+1)^2 adet. */
  x: Float64Array;
  y: Float64Array;
  /** Kaynak (birim kare) koordinatlari 0..1. */
  u: Float64Array;
  v: Float64Array;
  /** Ucgen tepe indeksleri, 3'er (n*n*2 ucgen). */
  tris: Uint32Array;
  n: number;
};

const UNIT: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/**
 * Birim kareyi n x n parcaya boler; her tepe homografi(birim kare -> corners) ile eslenir, sonra (varsa)
 * `displace(x, y)` ofseti eklenir (ofset TABAN hedef konumunda orneklenir). Homografi kurulamazsa null.
 */
export function buildMesh(corners: Quad, n: number, displace?: (x: number, y: number) => Point): Mesh | null {
  const N = Math.max(1, Math.floor(n));
  const H = computeHomography(UNIT, corners);
  if (!H) return null;
  const count = (N + 1) * (N + 1);
  const mesh: Mesh = {
    x: new Float64Array(count),
    y: new Float64Array(count),
    u: new Float64Array(count),
    v: new Float64Array(count),
    tris: new Uint32Array(N * N * 6),
    n: N,
  };
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const k = j * (N + 1) + i;
      const u = i / N;
      const v = j / N;
      const p = applyHomography(H, { x: u, y: v });
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
      let px = p.x;
      let py = p.y;
      if (displace) {
        const d = displace(px, py);
        px += d.x;
        py += d.y;
      }
      mesh.x[k] = px;
      mesh.y[k] = py;
      mesh.u[k] = u;
      mesh.v[k] = v;
    }
  }
  let t = 0;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const tl = j * (N + 1) + i;
      const tr = tl + 1;
      const bl = tl + (N + 1);
      const br = bl + 1;
      mesh.tris[t++] = tl;
      mesh.tris[t++] = tr;
      mesh.tris[t++] = br;
      mesh.tris[t++] = tl;
      mesh.tris[t++] = br;
      mesh.tris[t++] = bl;
    }
  }
  return mesh;
}

/** Izgara boyutu: buyuk kutuda 24, kucukte 12 (kisa kenar px'ine gore dogrusal, 150..600). */
export function meshSizeFor(shorterSidePx: number): number {
  const t = Math.min(1, Math.max(0, (shorterSidePx - 150) / 450));
  return Math.round(12 + 12 * t);
}

/**
 * src ucgeni -> dst ucgeni afin donusumu, ctx.setTransform(a,b,c,d,e,f) sirasinda:
 * x' = a*x + c*y + e ; y' = b*x + d*y + f. Dejenere (alani ~0) ucgende null.
 */
export function affineFromTriangles(src: readonly Point[], dst: readonly Point[]): [number, number, number, number, number, number] | null {
  if (src.length !== 3 || dst.length !== 3) return null;
  const [s0, s1, s2] = src;
  const [d0, d1, d2] = dst;
  const det = (s1.x - s0.x) * (s2.y - s0.y) - (s2.x - s0.x) * (s1.y - s0.y);
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  // [a c] ve [b d] icin: (s1-s0) -> (d1-d0), (s2-s0) -> (d2-d0)
  const a = ((d1.x - d0.x) * (s2.y - s0.y) - (d2.x - d0.x) * (s1.y - s0.y)) * inv;
  const c = ((d2.x - d0.x) * (s1.x - s0.x) - (d1.x - d0.x) * (s2.x - s0.x)) * inv;
  const b = ((d1.y - d0.y) * (s2.y - s0.y) - (d2.y - d0.y) * (s1.y - s0.y)) * inv;
  const d = ((d2.y - d0.y) * (s1.x - s0.x) - (d1.y - d0.y) * (s2.x - s0.x)) * inv;
  const e = d0.x - a * s0.x - c * s0.y;
  const f = d0.y - b * s0.x - d * s0.y;
  return [a, b, c, d, e, f];
}

export function triangleArea(t: readonly Point[]): number {
  return Math.abs((t[1].x - t[0].x) * (t[2].y - t[0].y) - (t[2].x - t[0].x) * (t[1].y - t[0].y)) / 2;
}

/** Ucgeni her kenari `px` kadar disa itecek sekilde agirlik merkezinden buyutur (dikis payi). */
export function expandTriangle(t: readonly Point[], px: number): [Point, Point, Point] {
  const cx = (t[0].x + t[1].x + t[2].x) / 3;
  const cy = (t[0].y + t[1].y + t[2].y) / 3;
  const per = Math.hypot(t[1].x - t[0].x, t[1].y - t[0].y) + Math.hypot(t[2].x - t[1].x, t[2].y - t[1].y) + Math.hypot(t[0].x - t[2].x, t[0].y - t[2].y);
  const area = triangleArea(t);
  if (!(per > 0) || !(area > 0) || !(px > 0)) return [t[0], t[1], t[2]];
  const inradius = (2 * area) / per;
  const k = 1 + px / inradius;
  const e = (p: Point): Point => ({ x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k });
  return [e(t[0]), e(t[1]), e(t[2])];
}
