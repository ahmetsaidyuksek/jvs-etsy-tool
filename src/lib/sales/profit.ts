// Satis / kar hesabi: SAF. Tum tutarlar SENT (USD).
// Kalem basina: ciro = fiyat x adet - indirim payi + kargo; Etsy ucretleri (listeleme x adet, islem orani x ciro,
// odeme orani x (ciro + vergi payi) + sabit pay); maliyet = birim maliyet x adet; kar = ciro - ucret - maliyet.
// Ads ilan duzeyinde (donemle orantili) dusulur.
import type { EtsyFeeConfig } from "@/lib/profiles/fees";

export type SaleVariation = { name: string; value: string };

export type SaleLine = {
  orderId: string;
  createdAt: Date;
  etsyListingId: string | null;
  title: string;
  quantity: number;
  priceCents: number;
  shippingCents: number;
  variations: SaleVariation[];
  /** itemsGrossCents: siparisteki tum kalemlerin fiyat x adet toplami (Etsy subtotal indirimden SONRAdir, pay icin kullanilmaz) */
  order: { itemsGrossCents: number; shippingCents: number; taxCents: number; discountCents: number; refundCents: number; itemCount: number };
  /** Birim maliyet (urun + genel); bilinmiyorsa null */
  unitCostCents: number | null;
};

export type LineResult = { revenueCents: number; feesCents: number; costCents: number; profitCents: number; costKnown: boolean; units: number };

const r = (n: number) => Math.round(n);

export function lineProfit(l: SaleLine, fee: Required<EtsyFeeConfig>): LineResult {
  const gross = l.priceCents * l.quantity;
  const share = l.order.itemsGrossCents > 0 ? gross / l.order.itemsGrossCents : 1 / Math.max(1, l.order.itemCount);
  const discount = r(l.order.discountCents * share);
  // Etsy kalem kargosu bossa siparis kargosu payla dagitilir
  const shipping = l.shippingCents > 0 ? l.shippingCents : r(l.order.shippingCents * share);
  // Iade (kismi dahil) ciroyu azaltir; Etsy islem ucretinin iadesi basitlik icin yok sayilir.
  const refund = r(l.order.refundCents * share);
  const revenue = gross - discount + shipping - refund;
  const tax = r(l.order.taxCents * share);
  const fees = r(fee.listingFeeCents * l.quantity + fee.transactionRate * revenue + fee.paymentRate * (revenue + tax) + fee.paymentFixedCents * share);
  const cost = l.unitCostCents == null ? 0 : l.unitCostCents * l.quantity;
  return { revenueCents: revenue, feesCents: fees, costCents: cost, profitCents: revenue - fees - cost, costKnown: l.unitCostCents != null, units: l.quantity };
}

export type Totals = { orders: number; units: number; revenueCents: number; feesCents: number; costCents: number; adsCents: number; profitCents: number; unknownCost: number };
const emptyTotals = (): Totals => ({ orders: 0, units: 0, revenueCents: 0, feesCents: 0, costCents: 0, adsCents: 0, profitCents: 0, unknownCost: 0 });
export const marginPct = (t: Pick<Totals, "profitCents" | "revenueCents">): number => (t.revenueCents > 0 ? Math.round((t.profitCents / t.revenueCents) * 1000) / 10 : 0);

function add(t: Totals, x: LineResult) {
  t.units += x.units;
  t.revenueCents += x.revenueCents;
  t.feesCents += x.feesCents;
  t.costCents += x.costCents;
  t.profitCents += x.profitCents;
  if (!x.costKnown) t.unknownCost += x.units;
}

export type AdsRow = { etsyListingId: string | null; title: string; spendCents: number; revenueCents: number; clicks: number; views: number; orders: number };
export type ListingRow = Totals & { key: string; etsyListingId: string | null; title: string; adsRevenueCents: number; roas: number | null };
export type BreakdownRow = Totals & { key: string };
export type DayRow = { day: string; revenueCents: number; profitCents: number };

/** Varyasyon adindan eksen: Style / Size / Color (Etsy adlari ve Turkce karsiliklari). */
export function axisOf(name: string): "style" | "size" | "color" | null {
  const n = name.toLowerCase();
  if (/(^|\b)(colou?r|renk)/.test(n)) return "color";
  if (/(^|\b)(size|beden)/.test(n)) return "size";
  if (/(^|\b)(style|model|type|tür|stil)/.test(n)) return "style";
  return null;
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/**
 * "Size: UnisexSweatshirt/2XL" gibi birlesik degerler (tek varyasyonda model + beden) kirilim icin ayrilir:
 * Style = "UnisexSweatshirt", Size = "2XL". Ayri bir Style varyasyonu varsa dokunulmaz.
 */
export function splitVariations(vars: readonly SaleVariation[]): SaleVariation[] {
  const hasStyle = vars.some((v) => axisOf(v.name) === "style");
  const out: SaleVariation[] = [];
  for (const v of vars) {
    const i = v.value.lastIndexOf("/");
    if (!hasStyle && axisOf(v.name) === "size" && i > 0 && i < v.value.length - 1) {
      out.push({ name: "Style", value: v.value.slice(0, i).trim() }, { name: v.name, value: v.value.slice(i + 1).trim() });
    } else out.push(v);
  }
  return out;
}

/** Donem raporu: toplamlar (Ads dahil), ilan tablosu, eksen kiriliMlari, gunluk seri. */
export function buildReport(lines: readonly SaleLine[], ads: readonly AdsRow[], fee: Required<EtsyFeeConfig>, range: { from: Date; to: Date }) {
  const totals = emptyTotals();
  const listings = new Map<string, ListingRow>();
  const axes = { style: new Map<string, BreakdownRow>(), size: new Map<string, BreakdownRow>(), color: new Map<string, BreakdownRow>() };
  const days = new Map<string, DayRow>();
  const orders = new Set<string>();
  const rowFor = (id: string | null, title: string): ListingRow => {
    const key = id ?? `t:${title.toLowerCase().slice(0, 60)}`;
    let row = listings.get(key);
    if (!row) {
      row = { ...emptyTotals(), key, etsyListingId: id, title, adsRevenueCents: 0, roas: null };
      listings.set(key, row);
    }
    return row;
  };
  for (const l of lines) {
    const x = lineProfit(l, fee);
    add(totals, x);
    orders.add(l.orderId);
    const lr = rowFor(l.etsyListingId, l.title);
    add(lr, x);
    for (const v of splitVariations(l.variations)) {
      const a = axisOf(v.name);
      if (!a) continue;
      const m = axes[a];
      const b = m.get(v.value) ?? { ...emptyTotals(), key: v.value };
      add(b, x);
      m.set(v.value, b);
    }
    const dk = dayKey(l.createdAt);
    const d = days.get(dk) ?? { day: dk, revenueCents: 0, profitCents: 0 };
    d.revenueCents += x.revenueCents;
    d.profitCents += x.profitCents;
    days.set(dk, d);
  }
  totals.orders = orders.size;
  let unmatchedAds = 0;
  for (const a of ads) {
    const id = a.etsyListingId;
    if (!id && !lines.some((l) => l.title.toLowerCase().startsWith(a.title.toLowerCase().slice(0, 40)))) {
      // satisi olmayan ve kimligi bilinmeyen: yine de ilan satiri acilir
      unmatchedAds += 0;
    }
    const row = id ? rowFor(id, a.title) : rowFor(null, a.title);
    row.adsCents += a.spendCents;
    row.adsRevenueCents += a.revenueCents;
    row.profitCents -= a.spendCents;
    totals.adsCents += a.spendCents;
    totals.profitCents -= a.spendCents;
  }
  for (const row of listings.values()) {
    row.roas = row.adsCents > 0 ? Math.round((row.adsRevenueCents / row.adsCents) * 100) / 100 : null;
  }
  // Gunluk seri: bos gunler de 0 ile (en fazla 400 gun)
  const series: DayRow[] = [];
  for (let d = new Date(Date.UTC(range.from.getUTCFullYear(), range.from.getUTCMonth(), range.from.getUTCDate())); d <= range.to && series.length < 400; d = new Date(d.getTime() + 86_400_000)) {
    series.push(days.get(dayKey(d)) ?? { day: dayKey(d), revenueCents: 0, profitCents: 0 });
  }
  const sortRows = <T extends Totals>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.revenueCents - a.revenueCents || b.adsCents - a.adsCents);
  return {
    totals,
    listings: sortRows(listings),
    style: sortRows(axes.style),
    size: sortRows(axes.size),
    color: sortRows(axes.color),
    days: series,
    unmatchedAds,
  };
}

export type SalesReport = ReturnType<typeof buildReport>;

/** Ads donemi rapor araligina orantilanir: harcama x (cakisan gun / donem gunu). */
export function prorate(spendCents: number, period: { start: Date; end: Date }, range: { from: Date; to: Date }): number {
  const day = 86_400_000;
  const ps = period.start.getTime();
  const pe = period.end.getTime() + day; // bitis gunu dahil
  const overlap = Math.max(0, Math.min(pe, range.to.getTime() + day) - Math.max(ps, range.from.getTime()));
  const len = Math.max(day, pe - ps);
  return Math.round((spendCents * overlap) / len);
}
