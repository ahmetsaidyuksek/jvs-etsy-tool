// ESKI "grup fiyati" ozelligi icin yalnizca GERI UYUMLULUK. Saf.
// Grup ozelligi kaldirildi: deger metni " / " icerse bile artik grup SAYILMAZ. Ancak eski kayitlar (variationsJson.groupPrices,
// sizeGroupPrices sutunu) ve eski ice aktarma dosyalari (group_prices / group_costs) grup fiyati tasiyabilir; etkin fiyatlar
// DEGISMESIN diye bu fiyatlar, grubun kendi fiyati bos olan degerlerine kopyalanir ("push-down") ve grup bilgisi atilir.
//
// Eski cozum zinciri: deger fiyati > deger grubunun fiyati > ... Push-down tam olarak bu zinciri deger duzeyine indirir.
// Grup fiyatlari yalniz fiyat kipi onlari kullaniyorsa gecerliydi (eski "size"/"both" = yeni "variation:<beden>"/"all");
// kip yoksa/none/renk ise yok sayiliyordu — bu durumda hicbir sey kopyalanmaz.

export type LegacyGroupPrice = { group: string; priceCents: number | null; costCents: number | null };

const SEP = " / ";

const cents = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

/** Eski grup fiyatlarini okur (bozuk girdi atilir; fiyati ve maliyeti bos olanlar ile tekrarlar atilir). */
export function parseLegacyGroupPrices(raw: unknown): LegacyGroupPrice[] {
  const list = typeof raw === "string" ? safeJson(raw) : raw;
  const out: LegacyGroupPrice[] = [];
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    if (typeof o.group !== "string" || !o.group.trim()) continue;
    const group = o.group.trim();
    if (out.some((g) => g.group === group)) continue;
    const price = cents(o.priceCents);
    const cost = cents(o.costCents);
    if (price == null && cost == null) continue;
    out.push({ group, priceCents: price != null && price > 0 ? price : null, costCents: cost });
  }
  return out;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** "Short Sleeve / S" -> "Short Sleeve"; ayrac yoksa null. Yalniz eski grup fiyatlarini eslemek icin (ice aktarma dahil). */
export function legacyGroupOf(value: string): string | null {
  const i = value.indexOf(SEP);
  if (i < 0) return null;
  return value.slice(0, i).trim() || null;
}

/** Grup fiyatlarini, kendi fiyati/maliyeti bos olan degerlere kopyalar (yeni dizi; deger sirasi ve sayisi ayni). */
export function pushDownGroupPrices<T extends { value: string; priceCents?: number | null; costCents?: number | null }>(
  values: readonly T[],
  groups: readonly LegacyGroupPrice[],
): T[] {
  if (groups.length === 0) return [...values];
  return values.map((v) => {
    const g = groups.find((x) => x.group === legacyGroupOf(v.value));
    if (!g) return v;
    const price = v.priceCents == null && g.priceCents != null ? g.priceCents : null;
    const cost = v.costCents == null && g.costCents != null ? g.costCents : null;
    if (price == null && cost == null) return v;
    return { ...v, ...(price != null ? { priceCents: price } : {}), ...(cost != null ? { costCents: cost } : {}) };
  });
}
