// Hesap hareketi toplamlari: SAF modul. Aylar Europe/Istanbul takvimine gore (sabit UTC+3).
import { istanbulDay } from "@/lib/sales/ship-by";
import { LEDGER_CATEGORIES, classifyEntry, type LedgerCategory, type LedgerOverrides } from "./classify";

export type LedgerRow = { createdAt: Date; amountCents: number; ledgerType: string; referenceType: string; description: string };

export type CategoryTotals = Record<LedgerCategory, number>;

export const emptyTotals = (): CategoryTotals => Object.fromEntries(LEDGER_CATEGORIES.map((c) => [c, 0])) as CategoryTotals;

/** Para cekme (payout) hesaptaki para hareketidir, kazanc degildir: net'e dahil edilmez. */
export function netOf(t: CategoryTotals): number {
  return LEDGER_CATEGORIES.reduce((s, c) => (c === "payout" ? s : s + t[c]), 0);
}

export function monthKey(d: Date): string {
  return istanbulDay(d).slice(0, 7);
}

/** "YYYY-MM" gecerli mi */
export function isMonthKey(v: string | undefined | null): v is string {
  return !!v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

const TR_OFFSET_MS = 3 * 3_600_000;

/** Ayin Europe/Istanbul sinirlari [from, to) ms (Turkiye sabit UTC+3). */
export function monthRangeMs(month: string): { fromMs: number; toMs: number } {
  const [y, m] = month.split("-").map(Number);
  return { fromMs: Date.UTC(y, m - 1, 1) - TR_OFFSET_MS, toMs: Date.UTC(y, m, 1) - TR_OFFSET_MS };
}

/** `endMonth` dahil geriye `count` ay, eskiden yeniye, "YYYY-MM". */
export function lastMonths(endMonth: string, count: number): string[] {
  const [y, m] = endMonth.split("-").map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export function totalsByCategory(rows: readonly LedgerRow[], overrides: LedgerOverrides): CategoryTotals {
  const t = emptyTotals();
  for (const r of rows) t[classifyEntry(r, overrides)] += r.amountCents;
  return t;
}

export type MonthRow = { month: string; totals: CategoryTotals; net: number };

/** Verilen aylar icin ay bazli kategori toplamlari (kayit olmayan ay sifir satirdir). */
export function monthlyTable(rows: readonly LedgerRow[], overrides: LedgerOverrides, months: readonly string[]): MonthRow[] {
  const by = new Map<string, CategoryTotals>(months.map((m) => [m, emptyTotals()]));
  for (const r of rows) {
    const t = by.get(monthKey(r.createdAt));
    if (t) t[classifyEntry(r, overrides)] += r.amountCents;
  }
  return months.map((month) => {
    const totals = by.get(month)!;
    return { month, totals, net: netOf(totals) };
  });
}

/**
 * "Gercek Etsy ucretleri": Etsy ucretleri + reklam (Offsite Ads/Etsy Ads), POZITIF tutar. Tahmin (listeleme, islem, odeme isleme,
 * Offsite Ads) ile ayni kapsamdir; kargo etiketi ve vergi dahil degildir.
 */
export function realFeesCents(t: CategoryTotals): number {
  return -(t.etsy_fee + t.marketing);
}

const DAY_MS = 86_400_000;
export const COVERAGE_SLACK_DAYS = 3;

/**
 * Hesap hareketi verisi [fromMs, toMs) donemini kapsiyor mu? En eski kayit donem basindan en fazla 3 gun sonra, en yeni kayit
 * donem sonundan (gelecek donemlerde `nowMs`'ten) en fazla 3 gun once olmali.
 */
export function ledgerCovers(args: { firstMs: number | null; lastMs: number | null; fromMs: number; toMs: number; nowMs: number }): boolean {
  if (args.firstMs == null || args.lastMs == null) return false;
  const slack = COVERAGE_SLACK_DAYS * DAY_MS;
  const end = Math.min(args.toMs, args.nowMs);
  return args.firstMs <= args.fromMs + slack && args.lastMs >= end - slack;
}
