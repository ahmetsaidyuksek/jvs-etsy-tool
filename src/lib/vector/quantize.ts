// Renk paleti cikarimi (saf). imagetracerjs'in kendi ornekleme paleti kucuk renk alanlarini (ince yazi, kucuk sekil)
// buyuk alanlarla karistiriyordu; burada opak pikseller uzerinde deterministik k-means++ benzeri bir kumeleme yapilir.
import type { RawImage } from "./prepare";

export type PaletteColor = { r: number; g: number; b: number; a: number };

type Bin = { r: number; g: number; b: number; n: number };

/** Kumeleme icin bir rengin en az bu kadar (piksel orani) kapsamasi gerekir; daha azi kenar yumusatma gurultusudur. */
const MIN_SEED_RATIO = 0.0005;
const ITERATIONS = 12;

const dist2 = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => (a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2;

/** Opak (alpha >= 128) pikselleri 5 bit/kanal kovalarina toplar; kovada gercek renklerin toplami tutulur. */
function histogram(img: RawImage): { bins: Bin[]; total: number } {
  const map = new Map<number, Bin>();
  const d = img.data;
  let total = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const key = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
    const bin = map.get(key);
    if (bin) {
      bin.r += d[i];
      bin.g += d[i + 1];
      bin.b += d[i + 2];
      bin.n++;
    } else map.set(key, { r: d[i], g: d[i + 1], b: d[i + 2], n: 1 });
    total++;
  }
  // Kova ortalamalari
  const bins = [...map.values()].map((b) => ({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n, n: b.n }));
  return { bins, total };
}

/**
 * En fazla `k` renkli palet. Ilk merkez en yaygin renk; sonrakiler mevcut merkezlere en uzak (yeterince yaygin) renk.
 * Ardindan agirlikli Lloyd adimlari. Bos kalan kumeler atilir; palet yayginliga gore siralanir.
 */
export function extractPalette(img: RawImage, k: number): PaletteColor[] {
  const { bins, total } = histogram(img);
  if (bins.length === 0) return [];
  const minN = Math.max(1, Math.floor(total * MIN_SEED_RATIO));
  const seeds = bins.filter((b) => b.n >= minN);
  const pool = seeds.length > 0 ? seeds : bins;

  const centers: { r: number; g: number; b: number }[] = [];
  let first = pool[0];
  for (const b of pool) if (b.n > first.n) first = b;
  centers.push({ r: first.r, g: first.g, b: first.b });
  while (centers.length < k) {
    let best: Bin | null = null;
    let bestD = 0;
    for (const b of pool) {
      let m = Infinity;
      for (const c of centers) m = Math.min(m, dist2(b, c));
      if (m > bestD) {
        bestD = m;
        best = b;
      }
    }
    // Kalan renkler mevcut merkezlere cok yakinsa (ayni rengin tonlari) yeni merkez acma
    if (!best || bestD < 24 * 24) break;
    centers.push({ r: best.r, g: best.g, b: best.b });
  }

  let counts: number[] = [];
  for (let it = 0; it < ITERATIONS; it++) {
    const acc = centers.map(() => ({ r: 0, g: 0, b: 0, n: 0 }));
    for (const b of bins) {
      let ci = 0;
      let cd = Infinity;
      for (let j = 0; j < centers.length; j++) {
        const dd = dist2(b, centers[j]);
        if (dd < cd) {
          cd = dd;
          ci = j;
        }
      }
      acc[ci].r += b.r * b.n;
      acc[ci].g += b.g * b.n;
      acc[ci].b += b.b * b.n;
      acc[ci].n += b.n;
    }
    acc.forEach((a, j) => {
      if (a.n > 0) centers[j] = { r: a.r / a.n, g: a.g / a.n, b: a.b / a.n };
    });
    counts = acc.map((a) => a.n);
  }
  return centers
    .map((c, j) => ({ c, n: counts[j] ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .map(({ c }) => ({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b), a: 255 }));
}

/** Seffaf piksellerin RGB'sini sifirlar: izleyici RGBA mesafesi kullandigi icin seffaf beyaz piksel aksi halde opak bir renge atanabilir. */
export function normalizeTransparent(img: RawImage): void {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
      d[i + 3] = 0;
    }
  }
}
