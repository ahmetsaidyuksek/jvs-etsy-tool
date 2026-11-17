const usdFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdCompactFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const trNumberFormatter = new Intl.NumberFormat("tr-TR");

export const PERIOD_OPTIONS = [7, 30, 90] as const;
export type PeriodDays = (typeof PERIOD_OPTIONS)[number];

/** Sadece 7, 30, 90 kabul eder; diger her deger 30'a duser. */
export function parseDays(value: string | string[] | undefined): PeriodDays {
  const n = typeof value === "string" ? Number(value) : NaN;
  return (PERIOD_OPTIONS as readonly number[]).includes(n) ? (n as PeriodDays) : 30;
}

export function formatNumber(value: number): string {
  return trNumberFormatter.format(value);
}

/** Sent cinsinden tutar -> USD metni (en-US). */
export function formatUsdCents(cents: number): string {
  return usdFormatter.format(cents / 100);
}

export function formatUsdCompact(dollars: number): string {
  return usdCompactFormatter.format(dollars);
}
