// Magaza sayaclari: ayristirma ve 7/30 gunluk fark hesabi. SAF modul.
import { dayDiff, istanbulDay } from "@/lib/sales/ship-by";
import type { EtsyShop } from "@/lib/etsy/types";

export type ShopStats = { numFavorers: number | null; reviewCount: number | null; reviewAverage: number | null; soldCount: number | null; activeListings: number | null };

const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function parseShopStats(shop: Pick<EtsyShop, "num_favorers" | "review_count" | "review_average" | "transaction_sold_count" | "listing_active_count">): ShopStats {
  return {
    numFavorers: n(shop.num_favorers),
    reviewCount: n(shop.review_count),
    reviewAverage: n(shop.review_average),
    soldCount: n(shop.transaction_sold_count),
    activeListings: n(shop.listing_active_count),
  };
}

export const statDay = (d: Date): string => istanbulDay(d);

export type Snapshot = ShopStats & { day: string };

export type StatDeltas = {
  /** Karsilastirilan gecmis kayit ile bugun arasindaki gercek gun sayisi (hedeften kisa olabilir) */
  spanDays: number;
  numFavorers: number | null;
  reviewCount: number | null;
  reviewAverage: number | null;
  soldCount: number | null;
  activeListings: number | null;
};

const diff = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : a - b);

/**
 * `latest` ile `targetDays` gun onceki durum arasindaki fark. Taban: hedef gunde ya da ondeki en son kayit; yoksa en eski kayit
 * (daha yeniyse gercek aralik `spanDays`'tir). latest'ten eski hic kayit yoksa null (gecmis yok).
 */
export function computeDeltas(snapshots: readonly Snapshot[], latest: Snapshot, targetDays: number): StatDeltas | null {
  const older = snapshots.filter((s) => s.day < latest.day).sort((a, b) => (a.day < b.day ? -1 : 1));
  if (older.length === 0) return null;
  const targetDay = new Date(Date.parse(`${latest.day}T00:00:00Z`) - targetDays * 86_400_000).toISOString().slice(0, 10);
  const atOrBefore = older.filter((s) => s.day <= targetDay);
  const base = atOrBefore.length > 0 ? atOrBefore[atOrBefore.length - 1] : older[0];
  return {
    spanDays: dayDiff(base.day, latest.day),
    numFavorers: diff(latest.numFavorers, base.numFavorers),
    reviewCount: diff(latest.reviewCount, base.reviewCount),
    reviewAverage: latest.reviewAverage !== null && base.reviewAverage !== null ? Math.round((latest.reviewAverage - base.reviewAverage) * 100) / 100 : null,
    soldCount: diff(latest.soldCount, base.soldCount),
    activeListings: diff(latest.activeListings, base.activeListings),
  };
}
