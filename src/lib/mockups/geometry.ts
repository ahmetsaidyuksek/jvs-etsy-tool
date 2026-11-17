// Baski alani kutusu geometrisi. Saf fonksiyonlar; kutu editoru (Faz 2b) ve tarayicida mockup
// olusturma (Faz 3) ayni matematigi kullanir. Koordinatlar gorselin genislik/yuksekligine GORELIDIR (0..1).

export const PRINT_ROLES = ["front", "back", "sleeve"] as const;
export type PrintRole = (typeof PRINT_ROLES)[number];
export const PRINT_ALIGNS = ["top-center", "center"] as const;
export type PrintAlign = (typeof PRINT_ALIGNS)[number];

export const PRINT_ROLE_LABELS: Record<PrintRole, string> = { front: "Ön", back: "Arka", sleeve: "Kol" };
export const PRINT_ALIGN_LABELS: Record<PrintAlign, string> = { "top-center": "Üst-orta", center: "Orta" };

export type Rect = { x: number; y: number; w: number; h: number };
export type PrintArea = Rect & { id: string; role: PrintRole; align: PrintAlign };
export type Point = { x: number; y: number };
export type Handle = "nw" | "ne" | "sw" | "se";

/** Bir kutunun gorselin genislik/yuksekligine gore alabilecegi en kucuk boyut. */
export const MIN_BOX_SIZE = 0.03;
export const MAX_PRINT_AREAS = 6;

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
 * `align`: "top-center" = tasarim kutunun ustune yaslanir, yatayda ortalanir; "center" = her iki yonde ortali.
 * Dondurulen dikdortgen mockup gorselinin piksel uzayindadir.
 */
export function placeDesign(
  box: Rect,
  imageW: number,
  imageH: number,
  designW: number,
  designH: number,
  align: PrintAlign,
): PixelRect {
  const bx = box.x * imageW;
  const by = box.y * imageH;
  const bw = box.w * imageW;
  const bh = box.h * imageH;
  if (!(designW > 0) || !(designH > 0) || !(bw > 0) || !(bh > 0)) return { x: bx, y: by, w: 0, h: 0 };
  const scale = Math.min(bw / designW, bh / designH);
  const w = designW * scale;
  const h = designH * scale;
  const x = bx + (bw - w) / 2;
  const y = align === "top-center" ? by : by + (bh - h) / 2;
  return { x, y, w, h };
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
    out.push({
      id,
      role: o.role as PrintRole,
      ...rect,
      align: PRINT_ALIGNS.includes(o.align as PrintAlign) ? (o.align as PrintAlign) : "top-center",
    });
    if (out.length >= MAX_PRINT_AREAS) break;
  }
  return out;
}
