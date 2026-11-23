// Gunluk goruntulenme/favori anlik goruntulerinin YEREL kaydi. Etsy'ye hicbir sey yazmaz; yalniz salt okunur
// getShopListings cevabindaki sayaclar yerel tabloya yazilir (ice aktarilan ilanlar dahil: yalnizca yerel istatistik).
import "server-only";
import { prisma } from "@/lib/db";
import type { EtsyApi } from "@/lib/etsy/client";
import type { EtsyShopListing } from "@/lib/etsy/types";
import { dayKey } from "./stats";

export type StatEntry = { etsyListingId: string; views: number; favorites: number };

const CHUNK = 400;

/** Etsy ilanlarindan kayit girdileri. Goruntulenme yalniz AKTIF ilanlarda anlamlidir (Etsy diger durumlarda 0 doner); digerleri atlanir. */
export function toStatEntries(listings: readonly Pick<EtsyShopListing, "listing_id" | "state" | "views" | "num_favorers">[]): StatEntry[] {
  const out: StatEntry[] = [];
  for (const r of listings) {
    if (r.state !== "active") continue;
    if (typeof r.views !== "number" || !Number.isFinite(r.views)) continue;
    out.push({ etsyListingId: String(r.listing_id), views: Math.max(0, Math.trunc(r.views)), favorites: Math.max(0, Math.trunc(Number(r.num_favorers) || 0)) });
  }
  return out;
}

/** Bugunun (UTC) anlik goruntusunu yazar/gunceller. Yerel eslesmesi olmayan ilanlar atlanir. Donus: yazilan satir sayisi. */
export async function recordSnapshots(entries: readonly StatEntry[], now = new Date()): Promise<number> {
  if (entries.length === 0) return 0;
  const date = dayKey(now);
  let written = 0;
  for (let i = 0; i < entries.length; i += CHUNK) {
    const part = entries.slice(i, i + CHUNK);
    const locals = await prisma.listing.findMany({ where: { etsyListingId: { in: part.map((e) => e.etsyListingId) } }, select: { id: true, etsyListingId: true } });
    const idByEtsy = new Map(locals.map((l) => [l.etsyListingId as string, l.id]));
    const rows = part.flatMap((e) => {
      const listingId = idByEtsy.get(e.etsyListingId);
      return listingId ? [{ listingId, views: e.views, favorites: e.favorites }] : [];
    });
    if (rows.length === 0) continue;
    const existing = await prisma.listingStatSnapshot.findMany({ where: { date, listingId: { in: rows.map((r) => r.listingId) } }, select: { id: true, listingId: true, views: true, favorites: true } });
    const byListing = new Map(existing.map((e) => [e.listingId, e]));
    const fresh = rows.filter((r) => !byListing.has(r.listingId));
    if (fresh.length > 0) await prisma.listingStatSnapshot.createMany({ data: fresh.map((r) => ({ ...r, date })) });
    for (const r of rows) {
      const prev = byListing.get(r.listingId);
      if (prev && (prev.views !== r.views || prev.favorites !== r.favorites)) {
        await prisma.listingStatSnapshot.update({ where: { id: prev.id }, data: { views: r.views, favorites: r.favorites } });
      }
    }
    written += rows.length;
  }
  return written;
}

/**
 * Hafif okuma adimi (gece cron'u): aktif ilanlari sayfa sayfa okuyup anlik goruntu yazar. Sure butcesi asilinca durur (kalan
 * ilanlar sonraki calismada). Etsy'ye yazma yok. Cagiran hatayi yutar (temizligi bozmaz).
 */
export async function snapshotActiveListings(api: Pick<EtsyApi, "getShopListings">, opts: { budgetMs: number; now?: Date }): Promise<{ recorded: number; pages: number; truncated: boolean }> {
  const started = Date.now();
  const PAGE = 100;
  let recorded = 0;
  let pages = 0;
  for (let offset = 0; ; offset += PAGE) {
    if (Date.now() - started > opts.budgetMs) return { recorded, pages, truncated: true };
    const page = await api.getShopListings({ state: "active", limit: PAGE, offset });
    pages++;
    recorded += await recordSnapshots(toStatEntries(page.results as EtsyShopListing[]), opts.now);
    if (page.results.length < PAGE || offset + PAGE >= page.count) break;
  }
  return { recorded, pages, truncated: false };
}
