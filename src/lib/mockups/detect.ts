// Bos mockup'ta ON baski alanini otomatik tahmin eder. Saf modul: DOM yok, RGBA Uint8ClampedArray + genislik/yukseklik alir.
// Iki mod: duz zemin (flat lay) -> siluet (Otsu, morfoloji, PCA egim); ortam fotografi (manken) -> gogusten tisort rengi + boyun (ten) ile merkez, yaka ve olcek; kutu duz.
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

/**
 * Ana giris: once zemin duz mu bakilir. Duz zemin (flat lay, seffaf PNG, studyo fonu) -> siluet modu;
 * gercek ortam fotografi (manken, oda, sokak) -> renk modu (gogusten tisort rengini buyutur).
 */
export function detectPrintArea(rgba: Uint8ClampedArray, width: number, height: number): DetectResult {
  if (!(width > 1) || !(height > 1) || rgba.length < width * height * 4) return fail("Could not read the image.");
  const img = downscaleRgba(rgba, width, height, DETECT_MAX_SIDE);
  // Duz zeminde siluet guvenilirdir (egik serme dahil); ortam fotografinda renk modu.
  if (isPlainBackground(img)) return detectOnPlain(img);
  return detectOnPhoto(img);
}

/** Kenar halkasinin %80'i medyan renge yakin (ya da seffaf) ise zemin duzdur. */
export function isPlainBackground({ data, w, h }: Img): boolean {
  const ring: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) ring.push(y * w + x);
  const transparent = ring.filter((p) => data[p * 4 + 3] < 128).length / ring.length;
  if (transparent > 0.5) return true;
  const opaque = ring.filter((p) => data[p * 4 + 3] >= 128);
  const bg = [0, 1, 2].map((c) => median(opaque.map((p) => data[p * 4 + c])));
  const near = opaque.filter((p) => Math.hypot(data[p * 4] - bg[0], data[p * 4 + 1] - bg[1], data[p * 4 + 2] - bg[2]) < 30).length;
  return near / Math.max(1, opaque.length) >= 0.8;
}

// --- Fotograf (renk) modu ----------------------------------------------------------------------------

/**
 * On baski kutusu (kullanicinin olcusu): yakadan 4 parmak asagi, yanlardan 4 parmak iceri, gobek deliginden 1 parmak yukari.
 * 4 parmak ~7 cm ~ govde (gogus) genisliginin 0.13u (yetiskin duz gogus genisligi ~50-56 cm); yaka -> gobek ~ 0.85 govde genisligi.
 */
export const FOUR_FINGERS = 0.13;
/** 1 parmak ~1.8 cm */
export const ONE_FINGER = FOUR_FINGERS / 4;
export const NECK_TO_NAVEL = 0.85;
export const PHOTO_BOX_WIDTH = 1 - 2 * FOUR_FINGERS;
export const PHOTO_BOX_TOP = FOUR_FINGERS;
/** Kutu yuksekligi (govde genisligine gore): yaka+4 parmak ile gobek-1 parmak arasi */
export const PHOTO_BOX_HEIGHT = NECK_TO_NAVEL - FOUR_FINGERS - ONE_FINGER;

const ycc = (r: number, g: number, b: number): number[] => [0.299 * r + 0.587 * g + 0.114 * b, -0.1687 * r - 0.3313 * g + 0.5 * b, 0.5 * r - 0.4187 * g - 0.0813 * b];

/** Isik (kivrim, golge) farkini az, renk tonu farkini cok sayan uzaklik (YCbCr). */
function toneDist(r: number, g: number, b: number, s: readonly number[]): number {
  const c = ycc(r, g, b);
  return Math.hypot((c[0] - s[0]) * 0.45, c[1] - s[1], c[2] - s[2]);
}

/** Gogus bolgesinde en duzgun (dusuk varyansli) pencereyi tohum secer: tisortun rengi. */
function pickSeed({ data, w, h }: Img): { color: number[]; x: number; y: number } | null {
  const win = Math.max(3, Math.round(Math.min(w, h) * 0.05));
  let best: { color: number[]; x: number; y: number; v: number } | null = null;
  for (const fy of [0.42, 0.5, 0.58, 0.35]) {
    for (const fx of [0.5, 0.45, 0.55, 0.4, 0.6]) {
      const x0 = Math.round(fx * w - win / 2);
      const y0 = Math.round(fy * h - win / 2);
      const px: number[][] = [];
      for (let y = Math.max(0, y0); y < Math.min(h, y0 + win); y++)
        for (let x = Math.max(0, x0); x < Math.min(w, x0 + win); x++) {
          const i = (y * w + x) * 4;
          if (data[i + 3] >= 128) px.push(ycc(data[i], data[i + 1], data[i + 2]));
        }
      if (px.length < 4) continue;
      const m = [0, 1, 2].map((c) => median(px.map((p) => p[c])));
      const v = px.reduce((a, p) => a + Math.hypot((p[0] - m[0]) * 0.45, p[1] - m[1], p[2] - m[2]), 0) / px.length;
      // merkeze yakinlik kucuk bir avantaj
      const score = v + Math.hypot(fx - 0.5, fy - 0.47) * 20;
      if (!best || score < best.v) best = { color: m, x: Math.round(fx * w), y: Math.round(fy * h), v: score };
    }
  }
  return best && best.v < 40 ? best : null;
}

/** Govde genisligi / boyun genisligi (on gorunus, yetiskin; ortalama). */
export const NECK_TO_TORSO = 3.4;

/** YCbCr ten araligi (aydinlik ve koyu tenler icin genis). */
function isSkin(r: number, g: number, b: number): boolean {
  const c = ycc(r, g, b);
  return c[0] > 40 && c[2] > 8 && c[2] < 50 && c[1] > -40 && c[1] < 8 && r > b;
}

/**
 * Tohumdan yukari cikarak gogus ortasi bandinda ten satirini arar: ilk ten satiri yaka cizgisidir (boynun alt ucu);
 * hemen ustundeki satirlarda en genis kesintisiz ten parcasi boyundur (merkez ve genislik).
 */
function findNeck({ data, w, h }: Img, sx: number, sy: number): { line: number; cx: number; width: number } | null {
  const reach = Math.round(0.14 * w);
  const minRun = Math.max(2, Math.round(0.03 * w));
  const skinRun = (y: number): { a: number; b: number } | null => {
    let best: { a: number; b: number } | null = null;
    let a = -1;
    for (let x = Math.max(0, sx - reach); x <= Math.min(w - 1, sx + reach) + 1; x++) {
      const i = (y * w + x) * 4;
      const on = x <= Math.min(w - 1, sx + reach) && data[i + 3] >= 128 && isSkin(data[i], data[i + 1], data[i + 2]);
      if (on && a < 0) a = x;
      if (!on && a >= 0) {
        const run = { a, b: x - 1 };
        if (run.b - run.a + 1 >= minRun && (!best || run.b - run.a > best.b - best.a)) best = run;
        a = -1;
      }
    }
    return best;
  };
  let line = -1;
  for (let y = sy; y >= Math.round(0.02 * h); y--) {
    if (skinRun(y)) {
      line = y + 1;
      break;
    }
  }
  if (line < 0) return null;
  const runs: { a: number; b: number }[] = [];
  const depth = Math.max(3, Math.round(0.05 * h));
  for (let y = line - 1; y >= Math.max(0, line - depth); y--) {
    const r = skinRun(y);
    if (r) runs.push(r);
  }
  if (runs.length < 2) return null;
  const width = median(runs.map((r) => r.b - r.a + 1));
  const cx = median(runs.map((r) => (r.a + r.b) / 2));
  if (width < 0.03 * w || width > 0.25 * w) return null;
  return { line, cx, width };
}

function detectOnPhoto(img: Img): DetectResult {
  const { data, w, h } = img;
  const seed = pickSeed(img);
  if (!seed) return fail("No uniform shirt color detected in the chest area.");
  const dist = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    dist[p] = data[i + 3] < 128 ? 999 : toneDist(data[i], data[i + 1], data[i + 2], seed.color);
  }
  // Tohum cevresindeki dagilima gore tolerans (kivrim ve golgeler icin pay)
  const around: number[] = [];
  const rad = Math.round(Math.min(w, h) * 0.12);
  for (let y = Math.max(0, seed.y - rad); y < Math.min(h, seed.y + rad); y++)
    for (let x = Math.max(0, seed.x - rad); x < Math.min(w, seed.x + rad); x++) around.push(dist[y * w + x]);
  around.sort((a, b) => a - b);
  const tol = Math.max(14, Math.min(42, (around[Math.floor(around.length * 0.6)] ?? 10) * 2.2 + 8));
  // Bolge buyutme (4-bagli); komsu farki cok buyukse (kenar) gecmez
  let mask: Uint8Array = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let sp = 0;
  const start = seed.y * w + seed.x;
  if (dist[start] > tol) return fail("Could not isolate the shirt color.");
  mask[start] = 1;
  stack[sp++] = start;
  while (sp > 0) {
    const p = stack[--sp];
    const x = p % w;
    const y = (p - x) / w;
    const tryQ = (q: number) => {
      if (mask[q] || dist[q] > tol || Math.abs(dist[q] - dist[p]) > tol * 0.8) return;
      mask[q] = 1;
      stack[sp++] = q;
    };
    if (x > 0) tryQ(p - 1);
    if (x < w - 1) tryQ(p + 1);
    if (y > 0) tryQ(p - w);
    if (y < h - 1) tryQ(p + w);
  }
  const r = Math.max(1, Math.round(Math.max(w, h) / 120));
  mask = morph(morph(mask, w, h, r, true), w, h, r, false);
  const comp = largestComponent(mask, w, h);
  if (!comp) return fail("Shirt not found.");
  fillHoles(comp, w, h);

  let area = 0;
  let minY = h;
  let maxY = -1;
  let minX = w;
  let maxX = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (comp[y * w + x]) {
        area++;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
  const areaFrac = area / (w * h);
  if (areaFrac < 0.02) return fail("Shirt too small or indistinct.");
  const H = maxY - minY + 1;

  // Satirda tohum sutununu iceren kesintisiz parca (govde)
  const runAt = (y: number, cx: number): [number, number] | null => {
    if (!comp[y * w + cx]) return null;
    let a = cx;
    let b = cx;
    while (a > 0 && comp[y * w + a - 1]) a--;
    while (b < w - 1 && comp[y * w + b + 1]) b++;
    return [a, b];
  };
  // Yaka: tohum sutunu cevresinde maskenin ilk satiri (yaka oyuntusunun alti)
  const cols: number[] = [];
  const span = Math.max(1, Math.round(w * 0.02));
  for (let x = seed.x - span; x <= seed.x + span; x++) {
    if (x < 0 || x >= w) continue;
    for (let y = minY; y <= maxY; y++)
      if (comp[y * w + x]) {
        cols.push(y);
        break;
      }
  }
  // Boyun (ten rengi) yakanin uzerinde: tisortun gercek merkezi, yaka cizgisi ve olcek icin en guvenilir isaret.
  const neckInfo = findNeck(img, seed.x, seed.y);
  const neck = neckInfo ? neckInfo.line : cols.length ? median(cols) : minY;
  // Govde genisligi: yakadan sonraki bantta parca genisliklerinin %30'luk dilimi (kollar ve eller genisletmez)
  const widths: { a: number; b: number }[] = [];
  const col = neckInfo ? Math.round(neckInfo.cx) : seed.x;
  const bandTop = neck + Math.round(0.12 * H);
  const bandBot = Math.min(maxY, neck + Math.round(0.55 * H));
  for (let y = bandTop; y <= bandBot; y++) {
    const run = runAt(y, col) ?? runAt(y, seed.x);
    if (run) widths.push({ a: run[0], b: run[1] });
  }
  if (widths.length < 3 && !neckInfo) return fail("Could not measure torso.");
  const sorted = [...widths].sort((p, q) => p.b - p.a - (q.b - q.a));
  const pick = sorted[Math.floor(sorted.length * 0.3)];
  let torsoW = pick ? pick.b - pick.a + 1 : 0;
  const mids = widths.filter((x) => Math.abs(x.b - x.a + 1 - torsoW) <= torsoW * 0.15).map((x) => (x.a + x.b) / 2);
  let cx = mids.length ? median(mids) : pick ? (pick.a + pick.b) / 2 : seed.x;
  if (neckInfo) {
    // Boyun merkezi esas; renk maskesi zemine tasarsa ya da golgede eksik kalirsa genislik boyundan
    cx = neckInfo.cx;
    const fromNeck = NECK_TO_TORSO * neckInfo.width;
    if (!(torsoW > 0.8 * fromNeck && torsoW < 1.25 * fromNeck)) torsoW = fromNeck;
  }

  // Standart on baski kutusu (her zaman duz)
  const bw = PHOTO_BOX_WIDTH * torsoW;
  const top = neck + PHOTO_BOX_TOP * torsoW;
  let bh = PHOTO_BOX_HEIGHT * torsoW;
  const room = Math.min(maxY, h - 1) - top - 0.03 * torsoW;
  if (bh > room) bh = Math.max(0.5 * bw, room);
  const box = clampRect({ x: (cx - bw / 2) / w, y: top / h, w: bw / w, h: bh / h });

  let confidence = 1;
  const reasons: string[] = [];
  const tw = torsoW / w;
  if (tw < 0.12 || tw > 0.95) {
    confidence *= 0.4;
    reasons.push("unexpected torso width");
  }
  if (areaFrac > 0.85) {
    confidence *= 0.2;
    reasons.push("shirt blends into background");
  }
  if (neck <= 1) {
    confidence *= 0.6;
    reasons.push("collar not found");
  }
  if (bh < bw) {
    confidence *= 0.8;
    reasons.push("shirt cut off at the bottom");
  }
  confidence = Math.round(Math.max(0, Math.min(1, confidence)) * 100) / 100;
  return {
    ok: true,
    confidence,
    rotationDeg: 0,
    box,
    garmentBounds: clampRect({ x: minX / w, y: minY / h, w: (maxX - minX + 1) / w, h: H / h }),
    reason: confidence < LOW_CONFIDENCE ? reasons.join(", ") || "low confidence" : undefined,
  };
}

// --- Duz zemin (siluet) modu -------------------------------------------------------------------------

function detectOnPlain({ data, w, h }: Img): DetectResult {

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
    if (maxD < MIN_DISTANCE_THRESHOLD) return fail("Could not distinguish the product from the background.");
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
  if (!comp) return fail("Could not distinguish the product from the background.");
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
  if (area < 20) return fail("Product too small.");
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
  if (!(W > 4) || !(H > 4)) return fail("Product too small.");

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
  // Govde olculebildiyse kullanicinin olcusu (yanlardan / yakadan / gobekten 4 parmak); olculemediyse eski oranlar
  const bw = haveBand ? PHOTO_BOX_WIDTH * torsoW : Math.min(BOX_TORSO_MAX * torsoW, Math.max(BOX_TORSO_MIN * torsoW, BOX_WIDTH_RATIO * W));
  const bh = haveBand ? Math.min(PHOTO_BOX_HEIGHT * torsoW, 0.7 * H) : Math.min(BOX_HEIGHT_RATIO * bw, BOX_MAX_HEIGHT_FRACTION * H);
  // Yaka bandi ~ kiyafet yuksekliginin %8i; kutu onun 4 parmak altindan baslar
  const vc = minV + (haveBand ? 0.08 * H + FOUR_FINGERS * torsoW : BOX_TOP_FRACTION * H) + bh / 2;
  const px = cx + uc * cos - vc * sin;
  const py = cy + uc * sin + vc * cos;
  const box = clampRect({ x: (px - bw / 2) / w, y: (py - bh / 2) / h, w: bw / w, h: bh / h });

  // 8) Guven
  let confidence = 1;
  const reasons: string[] = [];
  if (borderFrac > 0.1) {
    confidence *= Math.max(0.1, 1 - 2 * borderFrac);
    reasons.push("product touches the edge");
  }
  if (areaFrac < 0.1) {
    confidence *= 0.2;
    reasons.push("product too small");
  } else if (areaFrac > 0.9) {
    confidence *= 0.1;
    reasons.push("background indistinct");
  } else if (areaFrac < 0.2 || areaFrac > 0.8) {
    confidence *= 0.7;
  }
  const ratio = H / W;
  if (ratio < 0.45 || ratio > 2.5) {
    confidence *= 0.5;
    reasons.push("unexpected aspect ratio");
  }
  if (Math.abs(rawTilt) > MAX_TILT_DEG) {
    confidence *= 0.6;
    reasons.push("excessive tilt");
  }
  if (torsoW / W < 0.3) {
    confidence *= 0.6;
    reasons.push("unclear torso");
  }
  confidence = Math.round(Math.max(0, Math.min(1, confidence)) * 100) / 100;

  return {
    ok: true,
    confidence,
    rotationDeg: Math.round(tilt * 10) / 10,
    box,
    garmentBounds: clampRect({ x: minX / w, y: minY / h, w: (maxX - minX + 1) / w, h: (maxY - minY + 1) / h }),
    reason: confidence < LOW_CONFIDENCE ? reasons.join(", ") || "low confidence" : undefined,
  };
}
