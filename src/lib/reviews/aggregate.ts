// Yorum ozetleri ve eslesme: SAF modul.
import { resolveTransaction, type ListingIndex } from "@/lib/sales/match";

export type ReviewStats = { count: number; average: number | null; distribution: [number, number, number, number, number] };

export function reviewStats(ratings: readonly number[]): ReviewStats {
  const distribution: ReviewStats["distribution"] = [0, 0, 0, 0, 0];
  let sum = 0;
  let count = 0;
  for (const r of ratings) {
    if (!Number.isInteger(r) || r < 1 || r > 5) continue;
    distribution[r - 1]++;
    sum += r;
    count++;
  }
  return { count, average: count > 0 ? sum / count : null, distribution };
}

export type TxLite = { etsyListingId: string; sku: string; color: string | null; size: string | null };

export type ReviewLink = {
  listingId: string | null;
  listingTitle: string | null;
  skuCode: string | null;
  profileName: string | null;
  sectionName: string | null;
  color: string | null;
  size: string | null;
  /** Islem uzerinden mi (kesin) yoksa yalniz ilan uzerinden mi eslesti */
  by: "transaction" | "listing" | null;
};

/**
 * Yorumu ilana/SKU'ya/profile/renge baglar: once transaction_id -> yerel EtsyTransaction (satis eslestirme yardimcilariyla),
 * islem yoksa yalnizca Etsy listing_id uzerinden ilan (renk/beden bilinmez).
 */
export function linkReview(
  review: { listingId: string; transactionId: string | null },
  txById: ReadonlyMap<string, TxLite>,
  index: ListingIndex,
): ReviewLink {
  const tx = review.transactionId ? txById.get(review.transactionId) : undefined;
  const r = resolveTransaction(index, tx ? { etsyListingId: tx.etsyListingId, sku: tx.sku } : { etsyListingId: review.listingId, sku: "" });
  const matched = tx !== undefined || r.listing !== null;
  return {
    listingId: r.listing?.id ?? null,
    listingTitle: r.listing?.title ?? null,
    skuCode: r.skuCode,
    profileName: r.profileName,
    sectionName: r.sectionName,
    color: tx?.color ?? null,
    size: tx?.size ?? null,
    by: tx ? "transaction" : matched ? "listing" : null,
  };
}

export type BreakdownRow = { key: string; count: number; average: number };
export type ReviewDimension = "profile" | "sku" | "color";
export const UNKNOWN_KEY = "—";

export function reviewBreakdown(items: readonly { rating: number; link: ReviewLink }[], dim: ReviewDimension): BreakdownRow[] {
  const by = new Map<string, { n: number; sum: number }>();
  for (const it of items) {
    const raw = dim === "profile" ? it.link.profileName : dim === "sku" ? it.link.skuCode : it.link.color;
    const key = raw?.trim() || UNKNOWN_KEY;
    const g = by.get(key) ?? { n: 0, sum: 0 };
    g.n++;
    g.sum += it.rating;
    by.set(key, g);
  }
  return [...by.entries()]
    .map(([key, g]) => ({ key, count: g.n, average: g.sum / g.n }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export const LOW_RATING_MAX = 3;
export const LOW_REVIEW_DAYS = 30;
