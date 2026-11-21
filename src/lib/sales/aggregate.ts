// Satis toplulastirma: donem gruplama, boyut kirilimi, ciro/ucret/maliyet/kar tahmini, tarih araligi.
// Saf; tutarlar SENT, gunler UTC.
import { calcProfit, DEFAULT_FEE_CONFIG, type EtsyFeeConfig } from "@/lib/profiles/fees";

export type SaleLine = {
  transactionId: string;
  quantity: number;
  /** Birim fiyat */
  priceCents: number;
  sku: string;
  skuCode: string | null;
  designNumber: number | null;
  sectionName: string | null;
  profileName: string | null;
  color: string | null;
  size: string | null;
  /** Tum varyasyon cevaplari (3. varyasyon dahil); yoksa yalniz renk/beden kullanilir */
  variations?: { name: string; value: string }[];
  /** Birim maliyet; null = bilinmiyor */
  unitCostCents: number | null;
};

export type SaleOrder = {
  receiptId: string;
  at: number;
  shippingCents: number;
  discountCents: number;
  lines: SaleLine[];
};

const DAY_MS = 86_400_000;
export const UNKNOWN_LABEL = "Bilinmiyor";

// --- Tarih araligi -----------------------------------------------------------------------------

export const RANGE_PRESETS = [7, 30, 90, 365] as const;
export const MAX_CUSTOM_DAYS = 1100;

export const startOfUtcDay = (ms: number) => Math.floor(ms / DAY_MS) * DAY_MS;
export const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export type DateRange = { fromMs: number; toMs: number; days: number; preset: number | null };

function parseYmd(s: string | undefined): number | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(t) && dayKey(t) === s ? t : null;
}

/** [fromMs, toMs) araligi. Preset: bugun dahil son N gun. Ozel: from/to dahil; gecersizse 30 gun. */
export function resolveRange(input: { range?: string; from?: string; to?: string }, nowMs: number): DateRange {
  const today = startOfUtcDay(nowMs);
  const from = parseYmd(input.from);
  const to = parseYmd(input.to);
  if (input.range === "custom" && from != null && to != null) {
    const [a, b] = from <= to ? [from, to] : [to, from];
    const days = Math.min(MAX_CUSTOM_DAYS, Math.round((b - a) / DAY_MS) + 1);
    return { fromMs: a, toMs: a + days * DAY_MS, days, preset: null };
  }
  const n = Number(input.range);
  const preset = (RANGE_PRESETS as readonly number[]).includes(n) ? n : 30;
  return { fromMs: today - (preset - 1) * DAY_MS, toMs: today + DAY_MS, days: preset, preset };
}

// --- Gruplama ------------------------------------------------------------------------------------

export const GROUPS = ["day", "week", "month"] as const;
export type Group = (typeof GROUPS)[number];
export const parseGroup = (v: string | undefined): Group => ((GROUPS as readonly string[]).includes(v ?? "") ? (v as Group) : "day");

/** Donem anahtari: gun YYYY-MM-DD, hafta = Pazartesi'nin YYYY-MM-DD'si, ay YYYY-MM. */
export function bucketKey(ms: number, group: Group): string {
  if (group === "day") return dayKey(ms);
  if (group === "month") return dayKey(ms).slice(0, 7);
  const d = startOfUtcDay(ms);
  const dow = (new Date(d).getUTCDay() + 6) % 7; // Pazartesi = 0
  return dayKey(d - dow * DAY_MS);
}

function bucketKeys(range: DateRange, group: Group): string[] {
  const keys: string[] = [];
  for (let t = range.fromMs; t < range.toMs; t += DAY_MS) {
    const k = bucketKey(t, group);
    if (!keys.includes(k)) keys.push(k);
  }
  return keys;
}

// --- Ucret / kar ---------------------------------------------------------------------------------

export type OrderEconomics = {
  items: number;
  /** Alicinin odedigi: kalemler - indirim + kargo */
  revenueCents: number;
  feesCents: number;
  costCents: number;
  unknownCostItems: number;
};

/**
 * Siparis ekonomisi. Ucretler fees.ts calcProfit ile: islem + odeme + Ads, gelir (kalem - indirim + kargo) uzerinden;
 * ilan ucreti kalem adedi basina (Etsy satis basina yeniler), odeme sabit ucreti siparis basina.
 */
export function orderEconomics(order: SaleOrder, fees?: Partial<EtsyFeeConfig>): OrderEconomics {
  const cfg = { ...DEFAULT_FEE_CONFIG, ...fees };
  let items = 0;
  let itemsCents = 0;
  let costCents = 0;
  let unknownCostItems = 0;
  for (const l of order.lines) {
    items += l.quantity;
    itemsCents += l.priceCents * l.quantity;
    if (l.unitCostCents == null) unknownCostItems += l.quantity;
    else costCents += l.unitCostCents * l.quantity;
  }
  const base = Math.max(0, itemsCents - order.discountCents);
  const r = calcProfit({ priceCents: base, costCents: 0, buyerShippingCents: order.shippingCents, fees: cfg });
  const feesCents = r.feesCents - r.fees.listingCents + Math.round(cfg.listingFeeCents) * items;
  return { items, revenueCents: r.revenueCents, feesCents, costCents, unknownCostItems };
}

export type Totals = {
  orders: number;
  items: number;
  revenueCents: number;
  feesCents: number;
  costCents: number;
  /** Maliyeti bilinmeyen kalem adedi (kar bu kalemler icin maliyetsiz hesaplanir) */
  unknownCostItems: number;
  profitCents: number;
};

const emptyTotals = (): Totals => ({ orders: 0, items: 0, revenueCents: 0, feesCents: 0, costCents: 0, unknownCostItems: 0, profitCents: 0 });

function addOrder(t: Totals, e: OrderEconomics) {
  t.orders += 1;
  t.items += e.items;
  t.revenueCents += e.revenueCents;
  t.feesCents += e.feesCents;
  t.costCents += e.costCents;
  t.unknownCostItems += e.unknownCostItems;
  t.profitCents += e.revenueCents - e.feesCents - e.costCents;
}

export function summarize(orders: readonly SaleOrder[], fees?: Partial<EtsyFeeConfig>): Totals {
  const t = emptyTotals();
  for (const o of orders) addOrder(t, orderEconomics(o, fees));
  return t;
}

export type SeriesPoint = Totals & { key: string };

/** Aralikta bos donemler dahil, sirali seri. */
export function buildSeries(orders: readonly SaleOrder[], range: DateRange, group: Group, fees?: Partial<EtsyFeeConfig>): SeriesPoint[] {
  const map = new Map<string, SeriesPoint>(bucketKeys(range, group).map((key) => [key, { key, ...emptyTotals() }]));
  for (const o of orders) {
    if (o.at < range.fromMs || o.at >= range.toMs) continue;
    const p = map.get(bucketKey(o.at, group));
    if (p) addOrder(p, orderEconomics(o, fees));
  }
  return [...map.values()];
}

// --- Boyut kirilimi ------------------------------------------------------------------------------

export const DIMENSIONS = ["sku", "design", "section", "profile", "color", "size"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export const DIMENSION_LABELS: Record<Dimension, string> = {
  sku: "SKU",
  design: "Tasarım",
  section: "Bölüm",
  profile: "Profil",
  color: "Renk",
  size: "Beden",
};
/** "var:<ad>" = herhangi bir varyasyon adina gore kirilim (ör. var:Style). */
export const VAR_PREFIX = "var:";
export const parseDimension = (v: string | undefined): Dimension | `var:${string}` =>
  (DIMENSIONS as readonly string[]).includes(v ?? "") ? (v as Dimension) : v?.startsWith(VAR_PREFIX) && v.length > VAR_PREFIX.length ? (v as `var:${string}`) : "sku";
export const dimensionLabel = (d: Dimension | `var:${string}`): string => (d.startsWith(VAR_PREFIX) ? d.slice(VAR_PREFIX.length) : DIMENSION_LABELS[d as Dimension]);

/** Satirlardaki varyasyon adlari (ilk gorunme sirasiyla; renk/beden dahil). */
export function variationNames(orders: readonly SaleOrder[]): string[] {
  const out: string[] = [];
  for (const o of orders) for (const l of o.lines) for (const v of l.variations ?? []) if (!out.some((n) => n.toLowerCase() === v.name.toLowerCase())) out.push(v.name);
  return out;
}

export function dimensionKey(l: SaleLine, dim: Dimension | `var:${string}`): string {
  if (dim.startsWith(VAR_PREFIX)) {
    const n = dim.slice(VAR_PREFIX.length).toLowerCase();
    return l.variations?.find((v) => v.name.toLowerCase() === n)?.value ?? UNKNOWN_LABEL;
  }
  dim = dim as Dimension;
  const base = l.skuCode ?? (l.sku || UNKNOWN_LABEL);
  switch (dim) {
    case "sku":
      return base;
    case "design":
      return l.designNumber != null ? `${base} #${l.designNumber}` : base;
    case "section":
      return l.sectionName ?? UNKNOWN_LABEL;
    case "profile":
      return l.profileName ?? UNKNOWN_LABEL;
    case "color":
      return l.color ?? UNKNOWN_LABEL;
    case "size":
      return l.size ?? UNKNOWN_LABEL;
  }
}

export type BreakdownRow = { key: string; quantity: number; revenueCents: number; orders: number };
export type BreakdownSort = "quantity" | "revenue";
export const parseBreakdownSort = (v: string | undefined): BreakdownSort => (v === "revenue" ? "revenue" : "quantity");

export function breakdown(orders: readonly SaleOrder[], dim: Dimension | `var:${string}`, sort: BreakdownSort = "quantity"): BreakdownRow[] {
  const map = new Map<string, BreakdownRow & { seen: Set<string> }>();
  for (const o of orders) {
    for (const l of o.lines) {
      const key = dimensionKey(l, dim);
      const row = map.get(key) ?? { key, quantity: 0, revenueCents: 0, orders: 0, seen: new Set<string>() };
      row.quantity += l.quantity;
      row.revenueCents += l.priceCents * l.quantity;
      if (!row.seen.has(o.receiptId)) {
        row.seen.add(o.receiptId);
        row.orders += 1;
      }
      map.set(key, row);
    }
  }
  const primary = sort === "revenue" ? (r: BreakdownRow) => r.revenueCents : (r: BreakdownRow) => r.quantity;
  const secondary = sort === "revenue" ? (r: BreakdownRow) => r.quantity : (r: BreakdownRow) => r.revenueCents;
  return [...map.values()]
    .map(({ key, quantity, revenueCents, orders: n }) => ({ key, quantity, revenueCents, orders: n }))
    .sort((a, b) => primary(b) - primary(a) || secondary(b) - secondary(a) || a.key.localeCompare(b.key));
}
