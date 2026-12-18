// Baski alani kutusu geometrisi. Saf fonksiyonlar; kutu editoru (Faz 2b) ve tarayicida mockup
// olusturma (Faz 3) ayni matematigi kullanir. Koordinatlar gorselin genislik/yuksekligine GORELIDIR (0..1).

import { DESIGN_ROLES, DESIGN_ROLE_LABELS, type DesignRole } from "../design-roles";
import { isPerson } from "./persons";

/** Baski yerlesimleri = tasarim dosyasi rolleri (10 adet). "sleeve" = Sag Kol Disi (geriye donuk kimlik). */
export const PRINT_ROLES = DESIGN_ROLES;
export type PrintRole = DesignRole;
export const PRINT_ROLE_LABELS: Record<PrintRole, string> = DESIGN_ROLE_LABELS;

/** Tasarimin kutu ICINDEKI yatay/dikey hizasi. */
export const ALIGN_H = ["left", "center", "right"] as const;
export const ALIGN_V = ["top", "middle", "bottom"] as const;
export type AlignH = (typeof ALIGN_H)[number];
export type AlignV = (typeof ALIGN_V)[number];
export const ALIGN_H_LABELS: Record<AlignH, string> = { left: "Align left", center: "Center horizontally", right: "Align right" };
export const ALIGN_V_LABELS: Record<AlignV, string> = { top: "Align top", middle: "Center vertically", bottom: "Align bottom" };

/** full: tasarim kutuya sigar; mini: kutunun `miniScale` kadar (genislik/yukseklik) alt kutusuna sigar. */
export const PRINT_SIZES = ["full", "mini"] as const;
export type PrintSize = (typeof PRINT_SIZES)[number];
export const PRINT_SIZE_LABELS: Record<PrintSize, string> = { full: "Full Size", mini: "Mini Size" };
export const DEFAULT_MINI_SCALE = 0.35;
export const MIN_MINI_SCALE = 0.15;
export const MAX_MINI_SCALE = 0.8;

export type Rect = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };
/** Dort kose, goreli 0..1: sira TL, TR, BR, BL (TL = tasarimin sol-ust kosesinin gidecegi yer). */
export type Quad = [Point, Point, Point, Point];
export type PrintArea = Rect & {
  id: string;
  role: PrintRole;
  alignH: AlignH;
  alignV: AlignV;
  /** Varsayilan "full". */
  size?: PrintSize;
  /** Mini boyutta alt kutu orani (MIN_MINI_SCALE..MAX_MINI_SCALE); varsayilan DEFAULT_MINI_SCALE. */
  miniScale?: number;
  /** Derece, (-180,180]; dikdortgen merkezi etrafinda, PIKSEL uzayinda. Varsayilan 0. */
  rotation?: number;
  /** Varsa rect+rotation yerine yerlesimi belirler; rect = quadin sinir kutusu olarak senkron tutulur. */
  quad?: Quad | null;
  /** 0..1 kumas golge/isik siddeti. */
  shading?: number;
  /** 0..1 kirisik (displacement) siddeti. */
  warp?: number;
  /** Cok kisili mockup: kutunun kisisi (dad, mom, bride, p1...); bos = tek kisi */
  person?: string;
};
export type Handle = "nw" | "ne" | "sw" | "se";

/** Bir kutunun gorselin genislik/yuksekligine gore alabilecegi en kucuk boyut. */
export const MIN_BOX_SIZE = 0.03;
/** Kutu siniri: cok kisili mockup'larda kisi basina yerlesimler (ornegin 6 kisi x on/arka) icin 24. */
export const MAX_PRINT_AREAS = 24;

export const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** Surukleme: iki nokta -> (0..1 icine kirpilmis) dikdortgen. Noktalarin sirasi onemsizdir. */
export function normalizeRect(a: Point, b: Point): Rect {
  const x0 = clamp01(Math.min(a.x, b.x));
  const y0 = clamp01(Math.min(a.y, b.y));
  const x1 = clamp01(Math.max(a.x, b.x));
  const y1 = clamp01(Math.max(a.y, b.y));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Kutu en kucuk boyutun altindaysa (yanlislikla tiklama) gecersizdir. */
export function isValidRect(r: Rect, min: number = MIN_BOX_SIZE): boolean {
  return r.w >= min && r.h >= min;
}

/** Boyutu en az `min` yapar ve kutuyu tamamen 0..1 icinde tutar. */
export function clampRect(r: Rect, min: number = MIN_BOX_SIZE): Rect {
  const w = Math.min(1, Math.max(min, Number.isFinite(r.w) ? r.w : min));
  const h = Math.min(1, Math.max(min, Number.isFinite(r.h) ? r.h : min));
  const x = Math.min(1 - w, Math.max(0, Number.isFinite(r.x) ? r.x : 0));
  const y = Math.min(1 - h, Math.max(0, Number.isFinite(r.y) ? r.y : 0));
  return { x, y, w, h };
}

/** Tasima: boyut sabit, konum sinirlar icinde kalir. */
export function moveRect(r: Rect, dx: number, dy: number): Rect {
  return clampRect({ ...r, x: r.x + dx, y: r.y + dy });
}

/** Kose tutamacinin tersindeki kose sabit kalir; tutamac `p` noktasina gider (en kucuk boyut ve sinirlar korunur). */
export function resizeRect(r: Rect, handle: Handle, p: Point, min: number = MIN_BOX_SIZE): Rect {
  const left = handle === "nw" || handle === "sw";
  const top = handle === "nw" || handle === "ne";
  const ax = left ? r.x + r.w : r.x; // sabit kose
  const ay = top ? r.y + r.h : r.y;
  const px = clamp01(p.x);
  const py = clamp01(p.y);
  // Tutamac sabit koseyi gecmesin; en az `min` uzakta dursun.
  const nx = left ? Math.min(px, ax - min) : Math.max(px, ax + min);
  const ny = top ? Math.min(py, ay - min) : Math.max(py, ay + min);
  return clampRect(normalizeRect({ x: ax, y: ay }, { x: nx, y: ny }), min);
}

export type PixelRect = { x: number; y: number; w: number; h: number };

/**
 * Tasarimi kutunun icine "contain" ile yerlestirir (kirpma yok, oran korunur, buyutme/kucultme serbest).
 * `imageW/H` mockup gorselinin piksel boyutudur; kutu goreli koordinatlari buna gore pikselle carpilir.
 * `alignH/alignV`: tasarim kutunun icinde sola/ortaya/saga ve uste/ortaya/alta hizalanir. `size/miniScale`: mini ise tasarim
 * kutunun `miniScale` kadarina sigdirilir (hiza yine kutuya gore). Dondurulen dikdortgen mockup gorselinin piksel uzayindadir.
 */
export function placeDesign(
  box: Rect,
  imageW: number,
  imageH: number,
  designW: number,
  designH: number,
  place: PlaceOpts = {},
): PixelRect {
  const bx = box.x * imageW;
  const by = box.y * imageH;
  const bw = box.w * imageW;
  const bh = box.h * imageH;
  if (!(designW > 0) || !(designH > 0) || !(bw > 0) || !(bh > 0)) return { x: bx, y: by, w: 0, h: 0 };
  const l = localPlacement(bw, bh, designW, designH, place);
  return { x: bx + l.u * bw, y: by + l.v * bh, w: l.uw * bw, h: l.uh * bh };
}

export type PlaceOpts = { alignH?: AlignH; alignV?: AlignV; size?: PrintSize; miniScale?: number };

export const areaMiniScale = (a: { miniScale?: number }): number =>
  typeof a.miniScale === "number" && Number.isFinite(a.miniScale)
    ? Math.min(MAX_MINI_SCALE, Math.max(MIN_MINI_SCALE, a.miniScale))
    : DEFAULT_MINI_SCALE;
export const areaSize = (a: { size?: PrintSize }): PrintSize => (a.size === "mini" ? "mini" : "full");

/**
 * Kutunun KENDI (donmemis) cercevesinde tasarim yerlesimi, birim kare (0..1) cinsinden: {u,v} sol-ust, {uw,uh} boyut.
 * Mini: contain-fit alt kutu (bw*s x bh*s) icinde yapilir; hiza yine tum kutuya gore uygulanir.
 */
export function localPlacement(
  bw: number,
  bh: number,
  designW: number,
  designH: number,
  place: PlaceOpts = {},
): { u: number; v: number; uw: number; uh: number } {
  const f = place.size === "mini" ? areaMiniScale({ miniScale: place.miniScale }) : 1;
  const scale = Math.min((bw * f) / designW, (bh * f) / designH);
  const uw = (designW * scale) / bw;
  const uh = (designH * scale) / bh;
  const h = place.alignH ?? "center";
  const v = place.alignV ?? "middle";
  return { u: h === "left" ? 0 : h === "right" ? 1 - uw : (1 - uw) / 2, v: v === "top" ? 0 : v === "bottom" ? 1 - uh : (1 - uh) / 2, uw, uh };
}

// --- Donme, perspektif, gercekcilik ------------------------------------------------

export const DEFAULT_SHADING = 0.6;
export const DEFAULT_WARP = 0.35;
/** Quad koselerinin goreli uzayda gidebilecegi aralik (gorsel disina hafif tasmaya izin). */
export const QUAD_MIN = -0.25;
export const QUAD_MAX = 1.25;

export const areaShading = (a: { shading?: number }): number =>
  typeof a.shading === "number" && Number.isFinite(a.shading) ? a.shading : DEFAULT_SHADING;
export const areaWarp = (a: { warp?: number }): number =>
  typeof a.warp === "number" && Number.isFinite(a.warp) ? a.warp : DEFAULT_WARP;
export const areaRotation = (a: { rotation?: number }): number =>
  typeof a.rotation === "number" && Number.isFinite(a.rotation) ? a.rotation : 0;

const clampQ = (n: number): number => (Number.isFinite(n) ? Math.min(QUAD_MAX, Math.max(QUAD_MIN, n)) : 0);
const clampUnit = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** Aciyi (-180, 180] araligina getirir; sonlu degilse 0. */
export function normalizeAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let a = deg % 360;
  if (a > 180) a -= 360;
  else if (a <= -180) a += 360;
  return a === 0 ? 0 : a; // -0 -> 0
}

/** `p` noktasini `center` etrafinda `deg` derece doner (ekran koordinati, y asagi: pozitif = saat yonu). */
export function rotatePoint(p: Point, center: Point, deg: number): Point {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return { x: center.x + dx * c - dy * s, y: center.y + dx * s + dy * c };
}

/** Kutunun piksel uzayindaki koseleri (TL, TR, BR, BL): quad varsa quad, yoksa dondurulmus dikdortgen. */
export function areaCornersPx(area: PrintArea, imageW: number, imageH: number): Quad {
  if (area.quad) {
    return area.quad.map((p) => ({ x: p.x * imageW, y: p.y * imageH })) as Quad;
  }
  const bx = area.x * imageW;
  const by = area.y * imageH;
  const bw = area.w * imageW;
  const bh = area.h * imageH;
  const c = { x: bx + bw / 2, y: by + bh / 2 };
  const rot = areaRotation(area);
  const pts: Quad = [
    { x: bx, y: by },
    { x: bx + bw, y: by },
    { x: bx + bw, y: by + bh },
    { x: bx, y: by + bh },
  ];
  if (rot === 0) return pts;
  return pts.map((p) => rotatePoint(p, c, rot)) as Quad;
}

/** 3x3 homografi (satir-oncelikli, h[8]=1): src -> dst. Dejenere/tekil ise null. */
export function computeHomography(src: Point[], dst: Point[]): number[] | null {
  if (src.length !== 4 || dst.length !== 4) return null;
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: X, y: Y } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X]);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]);
  }
  if (!A.every((row) => row.every(Number.isFinite))) return null;
  const n = 8;
  let scale = 0;
  for (const row of A) for (let j = 0; j < n; j++) scale = Math.max(scale, Math.abs(row[j]));
  const eps = 1e-12 * Math.max(1, scale);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < eps) return null;
    [A[col], A[piv]] = [A[piv], A[col]];
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / A[col][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) A[r][c] -= f * A[col][c];
    }
  }
  const h = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = A[r][n];
    for (let c = r + 1; c < n; c++) sum -= A[r][c] * h[c];
    h[r] = sum / A[r][r];
  }
  if (!h.every(Number.isFinite)) return null;
  return [...h, 1];
}

/** Homografiyi noktaya uygular (perspektif bolmesiyle). Payda 0 ise sonuc sonsuz/NaN olabilir. */
export function applyHomography(H: number[], p: Point): Point {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
}

/** 3x3 tersi (adjugate / determinant), h[8]=1'e normalize. Tekil ise null. */
export function invertHomography(H: number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-14) return null;
  const inv = [
    A, -(b * i - c * h), b * f - c * e,
    B, a * i - c * g, -(a * f - c * d),
    C, -(a * h - b * g), a * e - b * d,
  ].map((v) => v / det);
  if (!inv.every(Number.isFinite)) return null;
  const k = inv[8] !== 0 ? inv[8] : 1;
  return inv.map((v) => v / k);
}

const UNIT_SQUARE: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Tasarimin 4 kosesinin (TL, TR, BR, BL) piksel uzayindaki yeri. Kutunun kendi yerel cercevesinde
 * contain-fit + align uygular; sonra donme (rect) veya homografi (quad) ile piksele tasir.
 * Dejenere girdide null.
 */
export function placeDesignCorners(
  area: PrintArea,
  imageW: number,
  imageH: number,
  designW: number,
  designH: number,
): Quad | null {
  if (!(designW > 0) || !(designH > 0) || !(imageW > 0) || !(imageH > 0)) return null;
  const corners = areaCornersPx(area, imageW, imageH);
  let bw: number;
  let bh: number;
  if (area.quad) {
    if (!isConvexQuad(area.quad)) return null;
    bw = (dist(corners[0], corners[1]) + dist(corners[3], corners[2])) / 2;
    bh = (dist(corners[0], corners[3]) + dist(corners[1], corners[2])) / 2;
  } else {
    bw = area.w * imageW;
    bh = area.h * imageH;
  }
  if (!(bw > 0) || !(bh > 0)) return null;
  const { u: u0, v: v0, uw, uh } = localPlacement(bw, bh, designW, designH, {
    alignH: area.alignH,
    alignV: area.alignV,
    size: areaSize(area),
    miniScale: area.miniScale,
  });
  const local: Quad = [
    { x: u0, y: v0 },
    { x: u0 + uw, y: v0 },
    { x: u0 + uw, y: v0 + uh },
    { x: u0, y: v0 + uh },
  ];
  if (area.quad) {
    const H = computeHomography(UNIT_SQUARE, corners);
    if (!H) return null;
    const out = local.map((p) => applyHomography(H, p));
    return out.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) ? (out as Quad) : null;
  }
  const bx = area.x * imageW;
  const by = area.y * imageH;
  const center = { x: bx + bw / 2, y: by + bh / 2 };
  const rot = areaRotation(area);
  return local.map((p) => {
    const px = { x: bx + p.x * bw, y: by + p.y * bh };
    return rot === 0 ? px : rotatePoint(px, center, rot);
  }) as Quad;
}

/**
 * Dortgen konveks, kendini kesmeyen, tutarli sarimli ve yeterince buyuk mu?
 * En kucuk alan: MIN_BOX_SIZE^2 (goreli uzayda; en kucuk kutunun alani) — bundan kucuk quad "cokmus" sayilir.
 * Iki sarim yonu de kabul edilir (yalnizca tutarlilik aranir).
 */
export function isConvexQuad(q: readonly Point[]): boolean {
  if (!Array.isArray(q) || q.length !== 4) return false;
  if (!q.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-12) return false; // dogrusal / cakisik
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false; // bow-tie veya konkav
  }
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2 >= MIN_BOX_SIZE * MIN_BOX_SIZE;
}

/** Mevcut (donmus) dikdortgenin koselerini goreli quad olarak verir (her kose [-0.25,1.25]'e kirpilir). Mevcut quad'i yok sayar. */
export function rectToQuad(area: PrintArea, imageW: number, imageH: number): Quad {
  const c = areaCornersPx(
    { id: area.id, role: area.role, alignH: area.alignH, alignV: area.alignV, x: area.x, y: area.y, w: area.w, h: area.h, rotation: area.rotation },
    imageW,
    imageH,
  );
  return c.map((p) => ({ x: clampQ(p.x / imageW), y: clampQ(p.y / imageH) })) as Quad;
}

/** Quad'in sinir kutusu (0..1 icine kirpilmis, en kucuk boyut korunur). */
export function quadBounds(q: readonly Point[]): Rect {
  const xs = q.map((p) => p.x);
  const ys = q.map((p) => p.y);
  const x0 = clampUnit(Math.min(...xs));
  const y0 = clampUnit(Math.min(...ys));
  const x1 = clampUnit(Math.max(...xs));
  const y1 = clampUnit(Math.max(...ys));
  return clampRect({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
}

/** Tum koseleri kaydirir; sinir kutusu [-0.25,1.25] icinde kalacak sekilde kaydirma sinirlanir. */
export function moveQuad(q: Quad, dx: number, dy: number): Quad {
  const xs = q.map((p) => p.x);
  const ys = q.map((p) => p.y);
  const sx = Math.min(QUAD_MAX - Math.max(...xs), Math.max(QUAD_MIN - Math.min(...xs), Number.isFinite(dx) ? dx : 0));
  const sy = Math.min(QUAD_MAX - Math.max(...ys), Math.max(QUAD_MIN - Math.min(...ys), Number.isFinite(dy) ? dy : 0));
  return q.map((p) => ({ x: p.x + sx, y: p.y + sy })) as Quad;
}

/** Tek kosesini tasir (kirpilir); sonuc konveks degilse ORIJINAL quad doner. */
export function setQuadCorner(q: Quad, index: number, p: Point): Quad {
  if (!Number.isInteger(index) || index < 0 || index > 3) return q;
  const next = q.map((c, i) => (i === index ? { x: clampQ(p.x), y: clampQ(p.y) } : { ...c })) as Quad;
  return isConvexQuad(next) ? next : q;
}

/** Imlec merkezin tam USTUNDEYKEN 0, saat yonu pozitif (ekran koordinati, y asagi). Sonuc (-180,180]. */
export function rotationFromPointer(centerPx: Point, pointerPx: Point): number {
  const dx = pointerPx.x - centerPx.x;
  const dy = pointerPx.y - centerPx.y;
  if (dx === 0 && dy === 0) return 0;
  return normalizeAngle((Math.atan2(dx, -dy) * 180) / Math.PI);
}

export function snapAngle(deg: number, step: number = 15): number {
  if (!Number.isFinite(deg) || !(step > 0)) return 0;
  return normalizeAngle(Math.round(deg / step) * step);
}

/**
 * Donmus dikdortgeni kose tutamacindan boyutlandirir. Imlec, kutunun donmemis yerel cercevesine (merkez etrafinda
 * -rotation) cevrilir; karsi kose DUNYA uzayinda sabit kalir (kayma yok). Sonuc 0..1 icine kirpilir (kirpma
 * kosenin biraz kaymasina yol acabilir). `pointer` goreli koordinattir; donme PIKSEL uzayinda yapilir.
 */
export function resizeRotatedRect(
  orig: Rect & { rotation?: number },
  handle: Handle,
  pointer: Point,
  imageW: number,
  imageH: number,
  min: number = MIN_BOX_SIZE,
): Rect {
  const rot = areaRotation(orig);
  if (rot === 0 || !(imageW > 0) || !(imageH > 0)) return resizeRect(orig, handle, pointer, min);
  const left = handle === "nw" || handle === "sw";
  const top = handle === "nw" || handle === "ne";
  const oc = { x: (orig.x + orig.w / 2) * imageW, y: (orig.y + orig.h / 2) * imageH };
  const pl = rotatePoint({ x: pointer.x * imageW, y: pointer.y * imageH }, oc, -rot);
  const ax = (left ? orig.x + orig.w : orig.x) * imageW; // sabit kose (yerel cerceve)
  const ay = (top ? orig.y + orig.h : orig.y) * imageH;
  const minW = min * imageW;
  const minH = min * imageH;
  const w = left ? Math.max(minW, ax - pl.x) : Math.max(minW, pl.x - ax);
  const h = top ? Math.max(minH, ay - pl.y) : Math.max(minH, pl.y - ay);
  const cLocal = { x: ax + (left ? -w / 2 : w / 2), y: ay + (top ? -h / 2 : h / 2) };
  const c = rotatePoint(cLocal, oc, rot);
  return clampRect({ x: (c.x - w / 2) / imageW, y: (c.y - h / 2) / imageH, w: w / imageW, h: h / imageH }, min);
}

/** Quad'i kaldirir, donmeyi sifirlar; rect = mevcut sinir kutusu olarak kalir. */
export function resetToRect(area: PrintArea): PrintArea {
  const rest = { ...area };
  delete rest.quad;
  delete rest.rotation;
  return rest;
}

function sanitizeQuad(raw: unknown): Quad | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const pts: Point[] = [];
  for (const p of raw) {
    if (typeof p !== "object" || p === null) return null;
    const { x, y } = p as Record<string, unknown>;
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    pts.push({ x: clampQ(x), y: clampQ(y) });
  }
  return isConvexQuad(pts) ? (pts as Quad) : null;
}

// --- Saklama bicimi ----------------------------------------------------------------

export function newBoxId(): string {
  return `b${Math.random().toString(36).slice(2, 10)}`;
}

/** Veritabanindaki JSON'u temizleyerek okur; bozuk/gecersiz kutular atilir. */
export function parsePrintAreas(json: string | null | undefined): PrintArea[] {
  if (!json) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  return sanitizePrintAreas(raw);
}

/** Eski `align` ("top-center" | "center") -> alignH/alignV. Gecersiz/eksik -> ortala + uste (eski varsayilan). */
export function migrateAlign(o: Record<string, unknown>): { alignH: AlignH; alignV: AlignV } {
  if (ALIGN_H.includes(o.alignH as AlignH) || ALIGN_V.includes(o.alignV as AlignV)) {
    return {
      alignH: ALIGN_H.includes(o.alignH as AlignH) ? (o.alignH as AlignH) : "center",
      alignV: ALIGN_V.includes(o.alignV as AlignV) ? (o.alignV as AlignV) : "middle",
    };
  }
  return { alignH: "center", alignV: o.align === "center" ? "middle" : "top" };
}

/** Yerlesim icin makul varsayilan kutu (goreli 0..1); on gorunumde: Sag = giyenin sagi = goruntunun solu. */
export function defaultBoxForRole(role: PrintRole): Rect {
  switch (role) {
    case "front":
    case "back":
      return { x: 0.3, y: 0.2, w: 0.4, h: 0.4 };
    case "sleeve":
      return { x: 0.06, y: 0.2, w: 0.14, h: 0.14 };
    case "sleeve_right_inner":
      return { x: 0.06, y: 0.38, w: 0.14, h: 0.14 };
    case "sleeve_left_outer":
      return { x: 0.8, y: 0.2, w: 0.14, h: 0.14 };
    case "sleeve_left_inner":
      return { x: 0.8, y: 0.38, w: 0.14, h: 0.14 };
    case "collar":
      return { x: 0.4, y: 0.05, w: 0.2, h: 0.08 };
    case "pocket":
      // Giyenin sol gogsu (goruntunun sagi), kucuk cep alani
      return { x: 0.58, y: 0.2, w: 0.12, h: 0.12 };
    case "shoulder_right":
      return { x: 0.2, y: 0.06, w: 0.14, h: 0.1 };
    case "shoulder_left":
      return { x: 0.66, y: 0.06, w: 0.14, h: 0.1 };
  }
}

export function sanitizePrintAreas(raw: unknown): PrintArea[] {
  if (!Array.isArray(raw)) return [];
  const out: PrintArea[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const o = item as Record<string, unknown>;
    if (!PRINT_ROLES.includes(o.role as PrintRole)) continue;
    const nums = [o.x, o.y, o.w, o.h];
    if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) continue;
    const rect = clampRect({ x: o.x as number, y: o.y as number, w: o.w as number, h: o.h as number });
    let id = typeof o.id === "string" && o.id.length > 0 && o.id.length <= 40 ? o.id : newBoxId();
    if (seen.has(id)) id = newBoxId();
    seen.add(id);
    const box: PrintArea = {
      id,
      role: o.role as PrintRole,
      ...rect,
      ...migrateAlign(o),
    };
    if (o.size === "mini") {
      box.size = "mini";
      if (typeof o.miniScale === "number" && Number.isFinite(o.miniScale)) box.miniScale = areaMiniScale({ miniScale: o.miniScale });
    }
    // 0 derece yazilmaz (varsayilan); gecersiz/sonlu olmayan alanlar tamamen birakilir.
    if (typeof o.rotation === "number" && Number.isFinite(o.rotation)) {
      const rot = normalizeAngle(o.rotation);
      if (rot !== 0) box.rotation = rot;
    }
    if (typeof o.shading === "number" && Number.isFinite(o.shading)) box.shading = clampUnit(o.shading);
    if (typeof o.warp === "number" && Number.isFinite(o.warp)) box.warp = clampUnit(o.warp);
    if (isPerson(o.person)) box.person = o.person;
    const quad = sanitizeQuad(o.quad);
    if (quad) {
      box.quad = quad;
      Object.assign(box, quadBounds(quad));
    }
    out.push(box);
    if (out.length >= MAX_PRINT_AREAS) break;
  }
  return out;
}
