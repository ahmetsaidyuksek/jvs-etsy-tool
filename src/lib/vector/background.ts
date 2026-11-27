// Arka plan algilama / kaldirma ve on isleme (saf; RGBA Uint8ClampedArray uzerinde).

export type Rgb = { r: number; g: number; b: number };

const ALPHA_OPAQUE = 128;

/** Goruntu verisinde belirgin seffaf piksel var mi. */
export function hasTransparency(data: ArrayLike<number>): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

/**
 * Kenar piksellerinden baskin rengi bulur. Kenarin cogu zaten seffafsa `null` (arka plan yok; mevcut alfa korunur).
 * Renkler 5 bit/kanala indirilerek sayilir; en sik kovanin ortalamasi dondurulur.
 * Kenarin en az %40'i tek kovadaysa arka plan sayilir (aksi halde tasarim kenara kadar uzaniyordur).
 */
export function detectBackgroundColor(data: ArrayLike<number>, width: number, height: number): Rgb | null {
  if (width < 2 || height < 2 || data.length < width * height * 4) return null;
  const counts = new Map<number, { n: number; r: number; g: number; b: number }>();
  let edge = 0;
  let transparent = 0;
  const visit = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    edge++;
    if (data[i + 3] < ALPHA_OPAQUE) {
      transparent++;
      return;
    }
    const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
    const e = counts.get(key);
    if (e) {
      e.n++;
      e.r += data[i];
      e.g += data[i + 1];
      e.b += data[i + 2];
    } else counts.set(key, { n: 1, r: data[i], g: data[i + 1], b: data[i + 2] });
  };
  for (let x = 0; x < width; x++) {
    visit(x, 0);
    visit(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    visit(0, y);
    visit(width - 1, y);
  }
  if (transparent / edge > 0.5) return null;
  let best: { n: number; r: number; g: number; b: number } | null = null;
  for (const e of counts.values()) if (!best || e.n > best.n) best = e;
  if (!best || best.n / edge < 0.4) return null;
  return { r: Math.round(best.r / best.n), g: Math.round(best.g / best.n), b: Math.round(best.b / best.n) };
}

/** Arka plan rengine `tolerance` (0-255, oklid) icindeki pikselleri seffaf yapar; yerinde degistirir, sayisini dondurur. */
export function removeBackground(data: Uint8ClampedArray, bg: Rgb, tolerance = 40): number {
  const t2 = tolerance * tolerance;
  let removed = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const dr = data[i] - bg.r;
    const dg = data[i + 1] - bg.g;
    const db = data[i + 2] - bg.b;
    if (dr * dr + dg * dg + db * db <= t2) {
      data[i + 3] = 0;
      removed++;
    }
  }
  return removed;
}

/** Yari seffaf pikselleri ikiliye indirger (baski icin hale/yumusak kenar yok): alfa >= 128 -> 255, aksi 0. */
export function binarizeAlpha(data: Uint8ClampedArray): void {
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] >= ALPHA_OPAQUE ? 255 : 0;
}

/**
 * Siluet (tek renk) maskesi: seffaflik varsa alfa, yoksa koyu/acik ayrimi (parlaklik < 128 on plan).
 * Sonuc: on plan siyah-opak, arka plan seffaf.
 */
export function toSilhouette(data: Uint8ClampedArray): void {
  const transparent = hasTransparency(data);
  for (let i = 0; i < data.length; i += 4) {
    const fg = transparent ? data[i + 3] >= ALPHA_OPAQUE : 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] < 128;
    data[i] = 0;
    data[i + 1] = 0;
    data[i + 2] = 0;
    data[i + 3] = fg ? 255 : 0;
  }
}
