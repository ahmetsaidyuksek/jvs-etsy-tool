// Beden yardimcilari (saf): yetiskin beden sirasi, cocuk bedeni, en buyuk beden siniri, birlesik duzen kisaltmasi.

/** Yetiskin beden merdiveni (uzun adlar); kisa adlar da taninir. */
export const SIZE_LADDER = ["X Small", "Small", "Medium", "Large", "X Large", "2X Large", "3X Large", "4X Large", "5X Large"] as const;
const SHORT_LADDER = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"] as const;
const SHORT_SIZES: Record<string, number> = { xs: 0, s: 1, m: 2, l: 3, xl: 4, "2xl": 5, xxl: 5, "3xl": 6, xxxl: 6, "4xl": 7, "5xl": 8 };

export const isYouthSize = (s: string): boolean => /^youth\b|^y(xs|s|m|l|xl)$/i.test(s.trim());

/** Yetiskin bedenin sirasi (0 = X Small); taninmazsa null. */
export function sizeRank(s: string): number | null {
  const x = s.trim().toLowerCase();
  const i = SIZE_LADDER.findIndex((l) => l.toLowerCase() === x);
  if (i >= 0) return i;
  return x in SHORT_SIZES ? SHORT_SIZES[x] : null;
}

/** En buyuk beden sinirinda kalan bedenler (cocuk ve taninmayan bedenler hep kalir). */
export function sizesUpTo(sizes: readonly string[], maxSize: string | null | undefined): string[] {
  const cap = maxSize ? sizeRank(maxSize) : null;
  if (cap === null) return [...sizes];
  return sizes.filter((s) => {
    if (isYouthSize(s)) return true;
    const r = sizeRank(s);
    return r === null || r <= cap;
  });
}

/** Birlesik duzende kisa beden: "2X Large" -> "2XL"; cocuk bedeni, etikette "Youth" yoksa "Y" onekiyle ("YM"). */
export function shortSize(size: string, label: string): string {
  const youth = isYouthSize(size);
  const core = size.trim().replace(/^youth\s+/i, "");
  const r = sizeRank(core);
  const short = r === null ? core : SHORT_LADDER[r];
  return youth && !/youth|kid/i.test(label) ? `Y${short}` : short;
}

/** Birlesik duzende ("Etiket / KISA") profil degerlerinden modelin sunulan bedenleri; birlesik degilse modelde olanlar. */
export function modelOfferedSizes(modelSizes: readonly string[], label: string, offered: readonly string[] | null | undefined): string[] | null {
  if (!offered || offered.length === 0) return null;
  if (!offered.some((z) => z.includes(" / "))) return offered.filter((z) => modelSizes.includes(z));
  const prefix = `${label} / `.toLowerCase();
  const shorts = new Set(offered.filter((z) => z.toLowerCase().startsWith(prefix)).map((z) => z.slice(prefix.length).toLowerCase()));
  return modelSizes.filter((sz) => shorts.has(shortSize(sz, label).toLowerCase()));
}
