import "server-only";
import { getEtsy } from "@/lib/etsy";
import type { EtsyApi } from "@/lib/etsy/client";
import type { EtsyShopListing, EtsyShopReceipt } from "@/lib/etsy/types";

export type ShopStats = {
  totals: {
    orders: number;
    revenueCents: number;
    itemsSold: number;
    views: number;
    favorites: number;
    activeListings: number;
  };
  daily: { date: string; orders: number; revenueCents: number }[];
  topListings: {
    listingId: number;
    title: string;
    views: number;
    favorites: number;
    sold: number;
    revenueCents: number;
    imageUrl: string | null;
  }[];
};

const DAY_MS = 86400_000;
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const toCentsOf = (p: { amount: number; divisor: number }) => Math.round((p.amount / p.divisor) * 100);

async function fetchAll<T>(fetchPage: (offset: number, limit: number) => Promise<{ count: number; results: T[] }>) {
  const limit = 100;
  const out: T[] = [];
  for (let offset = 0; ; offset += limit) {
    const page = await fetchPage(offset, limit);
    out.push(...page.results);
    if (page.results.length < limit || offset + limit >= page.count) break;
  }
  return out;
}

/** Son `days` gunun siparis ve ilan istatistikleri (onbellekleme yok). */
export async function getShopStats({ days }: { days: number }): Promise<ShopStats> {
  const api: EtsyApi = await getEtsy();
  const now = Date.now();
  const minCreated = Math.floor((now - days * DAY_MS) / 1000);

  const [receipts, listings] = await Promise.all([
    fetchAll<EtsyShopReceipt>((offset, limit) => api.getShopReceipts({ minCreated, limit, offset })),
    fetchAll<EtsyShopListing>((offset, limit) => api.getShopListings({ state: "active", limit, offset })),
  ]);
  const byId = new Map(listings.map((l) => [l.listing_id, l]));

  const daily = new Map<string, { orders: number; revenueCents: number }>();
  for (let i = days - 1; i >= 0; i--) daily.set(dayKey(now - i * DAY_MS), { orders: 0, revenueCents: 0 });

  const perListing = new Map<number, { title: string; sold: number; revenueCents: number }>();
  let orders = 0;
  let revenueCents = 0;
  let itemsSold = 0;

  for (const r of receipts) {
    const bucket = daily.get(dayKey(r.created_timestamp * 1000));
    let receiptRevenue = 0;
    for (const t of r.transactions) {
      const cents = toCentsOf(t.price) * t.quantity;
      receiptRevenue += cents;
      itemsSold += t.quantity;
      const agg = perListing.get(t.listing_id) ?? { title: t.title, sold: 0, revenueCents: 0 };
      agg.sold += t.quantity;
      agg.revenueCents += cents;
      perListing.set(t.listing_id, agg);
    }
    orders++;
    revenueCents += receiptRevenue;
    if (bucket) {
      bucket.orders++;
      bucket.revenueCents += receiptRevenue;
    }
  }

  const topListings = [...perListing.entries()]
    .map(([listingId, agg]) => {
      const l = byId.get(listingId);
      return {
        listingId,
        title: l?.title ?? agg.title,
        views: l?.views ?? 0,
        favorites: l?.num_favorers ?? 0,
        sold: agg.sold,
        revenueCents: agg.revenueCents,
        imageUrl: l?.images?.[0]?.url_570xN ?? null,
      };
    })
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, 10);

  return {
    totals: {
      orders,
      revenueCents,
      itemsSold,
      views: listings.reduce((s, l) => s + l.views, 0),
      favorites: listings.reduce((s, l) => s + l.num_favorers, 0),
      activeListings: listings.length,
    },
    daily: [...daily.entries()].map(([date, v]) => ({ date, ...v })),
    topListings,
  };
}
