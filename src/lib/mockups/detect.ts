// Bos mockup'ta ON baski alanini otomatik tahmin eder. Saf modul: DOM yok, RGBA Uint8ClampedArray + genislik/yukseklik alir.
// Adimlar: kucult -> kenardan arka plan rengi (medyan; seffaf PNG'de alfa) -> renk uzakligi + Otsu esigi -> morfoloji
// (kapama/acma) -> en buyuk bilesen + delik doldurma -> PCA ile egim -> donmus cerceve icinde govde ve kutu.
import { clampRect, type PrintRole, type Rect } from "./geometry";

/** Algilama icin uzun kenar (piksel). */
export const DETECT_MAX_SIDE = 320;
/** Otsu esiginin alt/ust siniri (RGB uzakligi, 0..442). */
export const MIN_DISTANCE_THRESHOLD = 22;
export const MAX_DISTANCE_THRESHOLD = 120;
/** Egim siniri (derece) ve bu degerin altindaki egimin sifirlanmasi. */
export const MAX_TILT_DEG = 35;
export const SNAP_TILT_DEG = 2;
/** Kutu oranlari. */
export const BOX_WIDTH_RATIO = 0.36; // kiyafet (kollar dahil) genisligine gore
export const BOX_TORSO_MIN = 0.4; // govde genisligine gore alt/ust sinir
export const BOX_TORSO_MAX = 0.65;
export const BOX_HEIGHT_RATIO = 1.25; // yukseklik / genislik
export const BOX_MAX_HEIGHT_FRACTION = 0.55; // kiyafet yuksekligine gore
export const BOX_TOP_FRACTION = 0.2; // yakadan (ust) asagi
export const TORSO_ROW_FRACTION = 0.45; // govde genisligi bu yukseklikte olculur
/** Bunun altindaki guven "Emin degilim" sayilir. */
export const LOW_CONFIDENCE = 0.5;

export type DetectResult = {
  ok: boolean;
  /** 0..1 */
  confidence: number;
  /** Derece; pozitif = saat yonu (kutu editorundeki `rotation` ile ayni). */
  rotationDeg: number;
  /** Donmemis kutu (merkezi etrafinda `rotationDeg` kadar donecek), goreli 0..1 */
  box: Rect;
  /** Kiyafetin eksen hizali sinir kutusu, goreli 0..1 */
  garmentBounds: Rect;
  reason?: string;
};

const ZERO: Rect = { x: 0, y: 0, w: 0, h: 0 };
const fail = (reason: string): DetectResult => ({ ok: false, confidence: 0, rotationDeg: 0, box: ZERO, garmentBounds: ZERO, reason });

/** Gorunum etiketinden rol: kol -> null (oneri yok), arka -> back, digerleri -> front. */
export function roleForViewLabel(label: string | null | undefined): PrintRole | null {
  const l = (label ?? "").toLocaleLowerCase("tr");
  if (/(^|[^a-zçğıöşü])(kol|sleeve)/.test(l)) return null;
  if (/(arka|back|rear)/.test(l)) return "back";
  return "front";
}

// --- Yardimcilar -----------------------------------------------------------------------------------

type Img = { data: Uint8ClampedArray; w: number; h: number };

/** Alfa agirlikli blok ortalamasi ile uzun kenari `maxSide`a indirir (buyutme yok). */
export function downscaleRgba(src: Uint8ClampedArray, w: number, h: number, maxSide: number): Img {
  const long = Math.max(w, h);
  if (long <= maxSide) return { data: src, w, h };
  const s = maxSide / long;
  const dw = Math.max(1, Math.round(w * s));
  const dh = Math.max(1, Math.round(h * s));
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let dy = 0; dy < dh; dy++) {
    const y0 = Math.floor((dy * h) / dh);
    const y1 = Math.max(y0 + 1, Math.floor(((dy + 1) * h) / dh));
    for (let dx = 0; dx < dw; dx++) {
      const x0 = Math.floor((dx * w) / dw);
      const x1 = Math.max(x0 + 1, Math.floor(((dx + 1) * w) / dw));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          const al = src[i + 3];
          r += src[i] * al;
          g += src[i + 1] * al;
          b += src[i + 2] * al;
          a += al;
          n++;
        }
      }
      const o = (dy * dw + dx) * 4;
      if (a > 0) {
        out[o] = r / a;
        out[o + 1] = g / a;
        out[o + 2] = b / a;
      }
      out[o + 3] = a / n;
    }
  }
  return { data: out, w: dw, h: dh };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const v = [...values].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)];
}

/** Histogramdan Otsu esigi. */
function otsu(hist: number[], total: number): number {
  let sum = 0;
  for (let i = 0; i < hist.length; i++) sum += i * hist[i];
  let wB = 0;
  let sumB = 0;
  let best = 0;
  let bestVar = -1;
  for (let t = 0; t < hist.length; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > bestVar) {
      bestVar = v;
      best = t;
    }
  }
  return best;
}

/** Kare cekirdekli (ayrilabilir) genisleme/asinma. `outside`: sinir disindaki piksel degeri. */
function morph(mask: Uint8Array, w: number, h: number, r: number, dilate: boolean): Uint8Array {
  const want = dilate ? 1 : 0;
  const outside = dilate ? 0 : 1;
  const tmp = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = false;
      for (let k = -r; k <= r && !hit; k++) {
        const xx = x + k;
        const v = xx < 0 || xx >= w ? outside : mask[y * w + xx];
        if (v === want) hit = true;
      }
      tmp[y * w + x] = hit ? want : 1 - want;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let hit = false;
      for (let k = -r; k <= r && !hit; k++) {
        const yy = y + k;
        const v = yy < 0 || yy >= h ? outside : tmp[yy * w + x];
        if (v === want) hit = true;
      }
      out[y * w + x] = hit ? want : 1 - want;
    }
  }
  return out;
}

/** 4-bagli bilesenler; en buyugunu dondurur (yoksa null). */
function largestComponent(mask: Uint8Array, w: number, h: number): Uint8Array | null {
  const label = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let bestId = 0;
  let bestSize = 0;
  let id = 0;
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || label[s]) continue;
    id++;
    let sp = 0;
    let size = 0;
    stack[sp++] = s;
    label[s] = id;
    while (sp > 0) {
      const p = stack[--sp];
      size++;
      const x = p % w;
      const y = (p - x) / w;
      const visit = (q: number) => {
        if (mask[q] && !label[q]) {
          label[q] = id;
          stack[sp++] = q;
        }
      };
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (y > 0) visit(p - w);
      if (y < h - 1) visit(p + w);
    }
    if (size > bestSize) {
      bestSize = size;
      bestId = id;
    }
  }
  if (bestId === 0) return null;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = label[i] === bestId ? 1 : 0;
  return out;
}

/** Kenardan ulasilamayan maske disi pikselleri (delikler) doldurur. */
function fillHoles(mask: Uint8Array, w: number, h: number): void {
  const reach = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let sp = 0;
  const push = (p: number) => {
    if (!mask[p] && !reach[p]) {
      reach[p] = 1;
      stack[sp++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (sp > 0) {
    const p = stack[--sp];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  for (let i = 0; i < mask.length; i++) if (!mask[i] && !reach[i]) mask[i] = 1;
}

// --- Ana fonksiyon ---------------------------------------------------------------------------------

export function detectPrintArea(rgba: Uint8ClampedArray, width: number, height: number): DetectResult {
  if (!(width > 1) || !(height > 1) || rgba.length < width * height * 4) return fail("Görsel okunamadı.");
  const { data, w, h } = downscaleRgba(rgba, width, height, DETECT_MAX_SIDE);

  // 1) Kenar halkasi (2 px) ve arka plan
  const ring: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) ring.push(y * w + x);
    }
  }
  const transparentRing = ring.filter((p) => data[p * 4 + 3] < 128).length / ring.length;
  let mask: Uint8Array = new Uint8Array(w * h);

  if (transparentRing > 0.5) {
    for (let p = 0; p < w * h; p++) mask[p] = data[p * 4 + 3] >= 128 ? 1 : 0;
  } else {
    const opaque = ring.filter((p) => data[p * 4 + 3] >= 128);
    const bg = [0, 1, 2].map((c) => median(opaque.map((p) => data[p * 4 + c])));
    const dist = new Float32Array(w * h);
    const hist = new Array<number>(443).fill(0);
    let maxD = 0;
    for (let p = 0; p < w * h; p++) {
      const i = p * 4;
      const a = data[i + 3];
      const d = a < 128 ? 0 : Math.hypot(data[i] - bg[0], data[i + 1] - bg[1], data[i + 2] - bg[2]);
      dist[p] = d;
      hist[Math.min(442, Math.round(d))]++;
      if (d > maxD) maxD = d;
    }
    if (maxD < MIN_DISTANCE_THRESHOLD) return fail("Arka plandan ayrışan bir ürün bulunamadı.");
    const t = Math.min(MAX_DISTANCE_THRESHOLD, Math.max(MIN_DISTANCE_THRESHOLD, otsu(hist, w * h)));
    for (let p = 0; p < w * h; p++) mask[p] = dist[p] > t ? 1 : 0;
    // Seffaf pikseller (kismi) arka plandir
    for (let p = 0; p < w * h; p++) if (data[p * 4 + 3] < 128) mask[p] = 0;
  }

  // 2) Temizlik: kapama (bosluklar) sonra acma (gurultu)
  const r = Math.max(1, Math.round(Math.max(w, h) / 160));
  mask = morph(morph(mask, w, h, r, true), w, h, r, false);
  mask = morph(morph(mask, w, h, r, false), w, h, r, true);

  // 3) En buyuk bilesen + delik doldurma
  const comp: Uint8Array | null = largestComponent(mask, w, h);
  if (!comp) return fail("Arka plandan ayrışan bir ürün bulunamadı.");
  fillHoles(comp, w, h);

  // 4) Istatistikler
  let area = 0;
  let sx = 0;
  let sy = 0;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!comp[y * w + x]) continue;
      area++;
      sx += x;
      sy += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (area < 20) return fail("Ürün çok küçük.");
  const cx = sx / area;
  const cy = sy / area;
  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!comp[y * w + x]) continue;
      const dx = x - cx;
      const dy = y - cy;
      cxx += dx * dx;
      cyy += dy * dy;
      cxy += dx * dy;
    }
  }
  let borderCount = 0;
  let borderLen = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        borderLen++;
        if (comp[y * w + x]) borderCount++;
      }
    }
  }
  const areaFrac = area / (w * h);
  const borderFrac = borderLen > 0 ? borderCount / borderLen : 0;

  // 5) Egim (PCA): ana eksen acisi mod 90 -> dikey eksenin egimi
  const major = (0.5 * Math.atan2(2 * cxy, cxx - cyy) * 180) / Math.PI;
  let rawTilt = ((major % 90) + 90) % 90;
  if (rawTilt > 45) rawTilt -= 90;
  let tilt = Math.max(-MAX_TILT_DEG, Math.min(MAX_TILT_DEG, rawTilt));
  if (Math.abs(tilt) < SNAP_TILT_DEG) tilt = 0;
  const rad = (tilt * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  // 6) Donmus cercevede (u sag, v asagi; merkez = agirlik merkezi) sinirlar
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!comp[y * w + x]) continue;
      const dx = x - cx;
      const dy = y - cy;
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }
  const W = maxU - minU;
  const H = maxV - minV;
  if (!(W > 4) || !(H > 4)) return fail("Ürün çok küçük.");

  // Govde genisligi: yuksekligin %45'indeki dar bantta
  const v0 = minV + TORSO_ROW_FRACTION * H;
  const half = Math.max(1, 0.02 * H);
  let bandMin = Infinity;
  let bandMax = -Infinity;
  let bandN = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!comp[y * w + x]) continue;
      const dx = x - cx;
      const dy = y - cy;
      const v = -dx * sin + dy * cos;
      if (Math.abs(v - v0) > half) continue;
      const u = dx * cos + dy * sin;
      bandN++;
      if (u < bandMin) bandMin = u;
      if (u > bandMax) bandMax = u;
    }
  }
  const haveBand = bandN >= 3;
  const torsoW = haveBand ? bandMax - bandMin : 0.6 * W;
  const uc = haveBand ? (bandMin + bandMax) / 2 : (minU + maxU) / 2;

  // 7) Kutu (donmus cercevede), sonra goruntu uzayina
  const bw = Math.min(BOX_TORSO_MAX * torsoW, Math.max(BOX_TORSO_MIN * torsoW, BOX_WIDTH_RATIO * W));
  const bh = Math.min(BOX_HEIGHT_RATIO * bw, BOX_MAX_HEIGHT_FRACTION * H);
  const vc = minV + BOX_TOP_FRACTION * H + bh / 2;
  const px = cx + uc * cos - vc * sin;
  const py = cy + uc * sin + vc * cos;
  const box = clampRect({ x: (px - bw / 2) / w, y: (py - bh / 2) / h, w: bw / w, h: bh / h });

  // 8) Guven
  let confidence = 1;
  const reasons: string[] = [];
  if (borderFrac > 0.1) {
    confidence *= Math.max(0.1, 1 - 2 * borderFrac);
    reasons.push("ürün görselin kenarına dayanıyor");
  }
  if (areaFrac < 0.1) {
    confidence *= 0.2;
    reasons.push("ürün çok küçük");
  } else if (areaFrac > 0.9) {
    confidence *= 0.1;
    reasons.push("arka plan ayrışmadı");
  } else if (areaFrac < 0.2 || areaFrac > 0.8) {
    confidence *= 0.7;
  }
  const ratio = H / W;
  if (ratio < 0.45 || ratio > 2.5) {
    confidence *= 0.5;
    reasons.push("beklenmedik şekil oranı");
  }
  if (Math.abs(rawTilt) > MAX_TILT_DEG) {
    confidence *= 0.6;
    reasons.push("çok eğik");
  }
  if (torsoW / W < 0.3) {
    confidence *= 0.6;
    reasons.push("gövde belirsiz");
  }
  confidence = Math.round(Math.max(0, Math.min(1, confidence)) * 100) / 100;

  return {
    ok: true,
    confidence,
    rotationDeg: Math.round(tilt * 10) / 10,
    box,
    garmentBounds: clampRect({ x: minX / w, y: minY / h, w: (maxX - minX + 1) / w, h: (maxY - minY + 1) / h }),
    reason: confidence < LOW_CONFIDENCE ? reasons.join(", ") || "düşük güven" : undefined,
  };
}
