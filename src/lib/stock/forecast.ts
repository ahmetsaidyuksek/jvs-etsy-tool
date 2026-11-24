// Stok tahmini: satis hizindan (urun x renk x beden) kac gunluk stok kaldigi ve ne kadar siparis edilecegi. SAF modul ("server-only" yok).
// Satis kalemleri profil -> stok kurallariyla (resolveBlank) bos urune eslenir; Baski merkeziyle ayni cozum.
import { resolveBlank, stockKey, type StockRule } from "./resolve";

export const FORECAST_WINDOWS = [30, 60, 90] as const;
export type ForecastWindow = (typeof FORECAST_WINDOWS)[number];
export const FORECAST_WEEKS = [2, 4, 8] as const;
export type ForecastWeeks = (typeof FORECAST_WEEKS)[number];
export const DEFAULT_FORECAST_WINDOW: ForecastWindow = 60;
export const DEFAULT_FORECAST_WEEKS: ForecastWeeks = 4;

const DAY_MS = 86_400_000;

export const parseForecastWindow = (v: string | undefined | null): ForecastWindow => ((FORECAST_WINDOWS as readonly number[]).includes(Number(v)) ? (Number(v) as ForecastWindow) : DEFAULT_FORECAST_WINDOW);
export const parseForecastWeeks = (v: string | undefined | null): ForecastWeeks => ((FORECAST_WEEKS as readonly number[]).includes(Number(v)) ? (Number(v) as ForecastWeeks) : DEFAULT_FORECAST_WEEKS);

/** Satilan (odenmis, iptal edilmemis) siparis kalemi. */
export type SoldLine = { profileId: string | null; color: string | null; size: string | null; quantity: number; createdAt: Date };
/** Zaten eslenmis acik (basilmamis) siparis kalemi: stoktan dusulecek adet. */
export type OpenLine = { productId: string; color: string; size: string; quantity: number };
export type ForecastStock = { productId: string; color: string; size: string; quantity: number };

export type ForecastInput = {
  soldLines: readonly SoldLine[];
  rules: readonly StockRule[];
  stocks: readonly ForecastStock[];
  openLines: readonly OpenLine[];
  now: Date;
  windowDays: number;
  targetWeeks: number;
  /**
   * Veri en eski kac gun geriye gidiyor (ilk siparisten bu yana). Kisa gecmiste hiz kucuk cikmasin diye
   * etkin pencere = min(windowDays, coverageDays). Verilmezse pencerenin tamami kullanilir.
   */
  coverageDays?: number | null;
};

export type ForecastRow = {
  productId: string;
  color: string;
  size: string;
  /** Pencerede satilan adet */
  sold: number;
  /** Gunluk satis hizi (adet/gun) */
  perDay: number;
  /** Haftalik satis hizi */
  perWeek: number;
  inStock: number;
  /** Acik siparislerin stoktan alacagi adet (henuz basilmamis) */
  openNeeded: number;
  /** inStock / perDay (stok <= 0 ise 0). Satisi olan satirlarda hiz > 0 oldugundan her zaman sayidir. */
  daysOfCover: number;
  /** Onerilen siparis: hedef hafta talebi - (stok - acik siparis ihtiyaci), yukari yuvarlanir, asla negatif degil */
  suggested: number;
};

export type ForecastResult = {
  rows: ForecastRow[];
  /** Pencerede satilmis ama bos urune eslenemeyen kalem adedi (kalem sayisi) */
  unmatchedLines: number;
  /** Hizin hesaplandigi etkin gun sayisi */
  effectiveDays: number;
};

/** Hedef hafta icin onerilen siparis (saf; testte dogrudan). */
export function suggestOrder(perDay: number, targetWeeks: number, inStock: number, openNeeded: number): number {
  const demand = perDay * 7 * targetWeeks;
  const available = inStock - openNeeded;
  // Kayan nokta artigi (ornegin 8.000000000000002) yukari yuvarlamayi bozmasin
  return Math.max(0, Math.ceil(demand - available - 1e-9));
}

export function computeForecast(input: ForecastInput): ForecastResult {
  const { soldLines, rules, stocks, openLines, now, windowDays, targetWeeks } = input;
  const effectiveDays = Math.max(1, input.coverageDays != null && input.coverageDays > 0 ? Math.min(windowDays, Math.ceil(input.coverageDays)) : windowDays);
  const from = now.getTime() - windowDays * DAY_MS;

  const sold = new Map<string, { productId: string; color: string; size: string; qty: number }>();
  let unmatchedLines = 0;
  for (const l of soldLines) {
    const at = l.createdAt.getTime();
    if (at < from || at > now.getTime()) continue;
    const r = resolveBlank(rules, l);
    if (!r.ok) {
      unmatchedLines++;
      continue;
    }
    const k = stockKey(r.productId, r.color, r.size);
    const cur = sold.get(k);
    if (cur) cur.qty += l.quantity;
    else sold.set(k, { productId: r.productId, color: r.color, size: r.size, qty: l.quantity });
  }

  const stockByKey = new Map(stocks.map((s) => [stockKey(s.productId, s.color, s.size), s]));
  const openByKey = new Map<string, number>();
  for (const o of openLines) {
    const k = stockKey(o.productId, o.color, o.size);
    openByKey.set(k, (openByKey.get(k) ?? 0) + o.quantity);
  }

  const rows: ForecastRow[] = [];
  for (const [k, s] of sold) {
    if (s.qty <= 0) continue;
    const stock = stockByKey.get(k);
    const inStock = stock?.quantity ?? 0;
    const openNeeded = openByKey.get(k) ?? 0;
    const perDay = s.qty / effectiveDays;
    rows.push({
      productId: s.productId,
      // Gorunen ad: stok kaydindaki yazim (varsa), yoksa kalemin yazimi
      color: stock?.color ?? s.color,
      size: stock?.size ?? s.size,
      sold: s.qty,
      perDay,
      perWeek: perDay * 7,
      inStock,
      openNeeded,
      daysOfCover: inStock <= 0 ? 0 : inStock / perDay,
      suggested: suggestOrder(perDay, targetWeeks, inStock, openNeeded),
    });
  }
  // Aciliyet: en az kalan gun once; esitlikte cok satan once, sonra ad
  rows.sort((a, b) => a.daysOfCover - b.daysOfCover || b.sold - a.sold || a.productId.localeCompare(b.productId) || a.color.localeCompare(b.color) || a.size.localeCompare(b.size, undefined, { numeric: true }));
  return { rows, unmatchedLines, effectiveDays };
}

export type ForecastExportRow = {
  product: string;
  supplierCode: string;
  color: string;
  size: string;
  sold: number;
  perWeek: number;
  inStock: number;
  daysOfCover: number;
  suggested: number;
};

export type ProductNames = { id: string; name: string; supplierCode: string | null };

/** Tabloya/dosyaya giden satirlar: urun adi ve tedarikci kodu eklenir; ondalik degerler 1 haneye yuvarlanir. Yalnizca onerisi > 0 olanlar istenirse `onlyOrder`. */
export function forecastExportRows(rows: readonly ForecastRow[], products: readonly ProductNames[], opts: { onlyOrder?: boolean } = {}): ForecastExportRow[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return rows
    .filter((r) => !opts.onlyOrder || r.suggested > 0)
    .map((r) => ({
      product: byId.get(r.productId)?.name ?? r.productId,
      supplierCode: byId.get(r.productId)?.supplierCode ?? "",
      color: r.color,
      size: r.size,
      sold: r.sold,
      perWeek: r1(r.perWeek),
      inStock: r.inStock,
      daysOfCover: r1(r.daysOfCover),
      suggested: r.suggested,
    }));
}
