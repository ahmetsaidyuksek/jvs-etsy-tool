import "server-only";
import { prisma } from "@/lib/db";
import { getEtsy, type EtsyApi } from "@/lib/etsy";
import { computeDeltas, parseShopStats, statDay, type Snapshot, type StatDeltas } from "./stats";

// SALT-OKUNUR: yalnizca GET shops/{id} (getShop) okunur; sayaclar yerel tabloya yazilir.

/** Bugunun (Europe/Istanbul) kaydini yazar ya da gunceller (gunde bir satir). */
export async function recordShopStats(opts: { api?: EtsyApi; now?: Date } = {}): Promise<Snapshot> {
  const api = opts.api ?? (await getEtsy());
  const stats = parseShopStats(await api.getShop());
  const day = statDay(opts.now ?? new Date());
  await prisma.shopStatSnapshot.upsert({ where: { day }, create: { day, ...stats }, update: stats });
  return { day, ...stats };
}

export type ShopStatsView = { latest: Snapshot; d7: StatDeltas | null; d30: StatDeltas | null };

/** Ana sayfa karti: son kayit ve 7/30 gunluk farklar; hic kayit yoksa null. */
export async function loadShopStatsView(): Promise<ShopStatsView | null> {
  const rows = await prisma.shopStatSnapshot.findMany({ orderBy: { day: "desc" }, take: 120 });
  if (rows.length === 0) return null;
  const snaps: Snapshot[] = rows.map((r) => ({ day: r.day, numFavorers: r.numFavorers, reviewCount: r.reviewCount, reviewAverage: r.reviewAverage, soldCount: r.soldCount, activeListings: r.activeListings }));
  const latest = snaps[0];
  return { latest, d7: computeDeltas(snaps, latest, 7), d30: computeDeltas(snaps, latest, 30) };
}
