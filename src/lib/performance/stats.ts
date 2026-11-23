// Ilan performansi: gunluk anlik goruntulerden (kumulatif sayaclar) donem farklari, donusum ve bayraklar. SAF; "server-only" yok.

export type StatSnapshot = { date: string; views: number; favorites: number };

/** Etsy goruntulenme sayaci gunde bir kez hesaplanir; bu yuzden anlik goruntu tarihi UTC gun anahtaridir. */
export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const ms = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export type WindowDelta = {
  views: number | null;
  favorites: number | null;
  /** Pencere baslangicinda anlik goruntu yoktu; en eski goruntuye gore hesaplandi (gercek aralik `spanDays`) */
  partial: boolean;
  spanDays: number;
};

const NO_DELTA: WindowDelta = { views: null, favorites: null, partial: false, spanDays: 0 };

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * Son `days` gunun farki: en yeni goruntu (<= today) eksi pencere baslangicindaki (today - days) ya da ondeki en son goruntu.
 * Baslangicta goruntu yoksa en eski goruntu kullanilir (partial). Tek goruntu varsa fark bilinmez (null).
 * Goruntulenme sayaci azalmaz (negatif 0'a sabitlenir); favori azalabilir.
 */
export function windowDelta(snaps: readonly StatSnapshot[], days: number, today: string): WindowDelta {
  const sorted = snaps.filter((s) => s.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) return NO_DELTA;
  const latest = sorted[sorted.length - 1];
  const start = addDays(today, -days);
  let baseline: StatSnapshot | undefined;
  for (const s of sorted) if (s.date <= start) baseline = s;
  let partial = false;
  if (!baseline) {
    baseline = sorted[0];
    partial = true;
  }
  if (baseline.date === latest.date) return NO_DELTA;
  return {
    views: Math.max(0, latest.views - baseline.views),
    favorites: latest.favorites - baseline.favorites,
    partial,
    spanDays: daysBetween(baseline.date, latest.date),
  };
}

/** Son `days` gunun gunluk goruntulenme artislari (eskiden yeniye); veri olmayan gunler 0. */
export function viewsSparkline(snaps: readonly StatSnapshot[], days: number, today: string): number[] {
  const sorted = snaps.filter((s) => s.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const valueAt = (date: string): number | null => {
    let v: number | null = null;
    for (const s of sorted) {
      if (s.date <= date) v = s.views;
      else break;
    }
    return v;
  };
  const out: number[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const cur = valueAt(d);
    const prev = valueAt(addDays(d, -1));
    out.push(cur !== null && prev !== null ? Math.max(0, cur - prev) : 0);
  }
  return out;
}

/** Donusum orani (satis / goruntulenme); goruntulenme bilinmiyorsa ya da 0 ise null. */
export function conversionRate(sales: number, views: number | null): number | null {
  if (views === null || views <= 0) return null;
  return sales / views;
}

export const PERF_FLAGS = ["highViewsNoSales", "lowViews", "favoritesNoSales"] as const;
export type PerfFlag = (typeof PERF_FLAGS)[number];

export const HIGH_VIEWS_30D = 50;
export const LOW_VIEWS_30D = 10;
export const FAVORITES_NO_SALE_30D = 5;

/** Bayraklar yalnizca goruntulenme verisi varsa uretilir; "az goruntulenme" yalnizca aktif ilanlarda. */
export function perfFlags(i: { views30: number | null; favorites30: number | null; sales30: number; active: boolean }): PerfFlag[] {
  const flags: PerfFlag[] = [];
  if (i.views30 === null) return flags;
  if (i.views30 >= HIGH_VIEWS_30D && i.sales30 === 0) flags.push("highViewsNoSales");
  if (i.active && i.views30 < LOW_VIEWS_30D) flags.push("lowViews");
  if (i.favorites30 !== null && i.favorites30 >= FAVORITES_NO_SALE_30D && i.sales30 === 0) flags.push("favoritesNoSales");
  return flags;
}
