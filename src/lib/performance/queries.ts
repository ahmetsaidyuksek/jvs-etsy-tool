// Performans tablosu / ilan detay istatistikleri icin TOPLU okuma. Yalnizca okur.
import "server-only";
import { prisma } from "@/lib/db";
import type { ListingDTO } from "@/lib/listing-types";
import { listListingsFull } from "@/lib/repositories/listings";
import { countsAsSale } from "@/lib/sales/parse";
import { computeSeo } from "@/lib/seo/load";
import type { SeoResult } from "@/lib/seo/score";
import { addDays, conversionRate, dayKey, perfFlags, viewsSparkline, windowDelta, type PerfFlag, type StatSnapshot } from "./stats";

const CHUNK = 400;
/** 30 gunluk pencerenin baslangicindaki goruntuyu bulmak icin biraz fazla geriye bakilir */
const LOOKBACK_DAYS = 45;
const PERF_TAKE = 2000;

export type PerfRow = {
  id: string;
  title: string;
  sku: string | null;
  state: string;
  origin: string;
  sectionId: string | null;
  profileId: string | null;
  imageUrl: string | null;
  etsyListingId: string | null;
  /** null = henuz iki anlik goruntu yok (veri yok) */
  views30: number | null;
  favorites30: number | null;
  views7: number | null;
  favorites7: number | null;
  /** Goruntulenme/favori verisi tam 30 gunu kapsamiyor */
  partial: boolean;
  /** Gercek fark araligi (gun) */
  spanDays: number;
  /** Son 30 gunde satilan adet */
  sales30: number;
  /** satis / goruntulenme (30 gun); veri yoksa null */
  conversion: number | null;
  seoScore: number;
  seoBand: SeoResult["band"];
  spark: number[];
  flags: PerfFlag[];
};

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Verilen ilanlar icin performans satirlari. Etsy'ye hic gonderilmemis (Etsy kimligi yok) ilanlar atlanir. */
export async function computePerformance(listings: readonly ListingDTO[], now = new Date()): Promise<PerfRow[]> {
  const withEtsy = listings.filter((l) => l.etsyListingId);
  if (withEtsy.length === 0) return [];
  const today = dayKey(now);
  const since = new Date(now.getTime() - 30 * 86_400_000);

  const snapsByListing = new Map<string, StatSnapshot[]>();
  for (const ids of chunks(withEtsy.map((l) => l.id))) {
    const rows = await prisma.listingStatSnapshot.findMany({
      where: { listingId: { in: ids }, date: { gte: addDays(today, -LOOKBACK_DAYS) } },
      select: { listingId: true, date: true, views: true, favorites: true },
    });
    for (const r of rows) {
      const arr = snapsByListing.get(r.listingId) ?? [];
      arr.push({ date: r.date, views: r.views, favorites: r.favorites });
      snapsByListing.set(r.listingId, arr);
    }
  }

  const salesByEtsy = new Map<string, number>();
  const tx = await prisma.etsyTransaction.findMany({
    where: { createdAt: { gte: since } },
    select: { etsyListingId: true, quantity: true, receipt: { select: { status: true, isPaid: true } } },
  });
  for (const t of tx) if (countsAsSale(t.receipt)) salesByEtsy.set(t.etsyListingId, (salesByEtsy.get(t.etsyListingId) ?? 0) + t.quantity);

  const seo = await computeSeo(withEtsy);

  return withEtsy.map((l) => {
    const snaps = snapsByListing.get(l.id) ?? [];
    const d30 = windowDelta(snaps, 30, today);
    const d7 = windowDelta(snaps, 7, today);
    const sales30 = salesByEtsy.get(l.etsyListingId as string) ?? 0;
    const s = seo.get(l.id);
    return {
      id: l.id,
      title: l.title,
      sku: l.sku,
      state: l.state,
      origin: l.origin,
      sectionId: l.sectionId,
      profileId: l.profileId,
      imageUrl: [...l.images].sort((a, b) => a.rank - b.rank)[0]?.url ?? null,
      etsyListingId: l.etsyListingId,
      views30: d30.views,
      favorites30: d30.favorites,
      views7: d7.views,
      favorites7: d7.favorites,
      partial: d30.partial,
      spanDays: d30.spanDays,
      sales30,
      conversion: conversionRate(sales30, d30.views),
      seoScore: s?.score ?? 0,
      seoBand: s?.band ?? "poor",
      spark: viewsSparkline(snaps, 30, today),
      flags: perfFlags({ views30: d30.views, favorites30: d30.favorites, sales30, active: l.state === "active" }),
    };
  });
}

export type PerfFilters = { section?: string; profile?: string; origin?: "app" | "imported" };

export async function loadPerformanceRows(filters: PerfFilters = {}, now = new Date()): Promise<PerfRow[]> {
  const listings = await listListingsFull({ sectionId: filters.section, profileId: filters.profile, origin: filters.origin, take: PERF_TAKE });
  return computePerformance(listings, now);
}

/** Tek ilanin istatistikleri (ilan detay sayfasi); Etsy'ye gonderilmemisse null. */
export async function loadListingPerformance(listing: ListingDTO, now = new Date()): Promise<PerfRow | null> {
  return (await computePerformance([listing], now))[0] ?? null;
}
