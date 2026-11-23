const usdFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdCompactFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const numberFormatters: Record<string, Intl.NumberFormat> = {};

export function formatNumber(value: number, intlTag = "tr-TR"): string {
  return (numberFormatters[intlTag] ??= new Intl.NumberFormat(intlTag)).format(value);
}

/** Sent cinsinden tutar -> USD metni (en-US). */
export function formatUsdCents(cents: number): string {
  return usdFormatter.format(cents / 100);
}

export function formatUsdCompact(dollars: number): string {
  return usdCompactFormatter.format(dollars);
}
