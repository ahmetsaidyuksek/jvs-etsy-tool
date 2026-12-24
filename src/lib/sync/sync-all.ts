import { selectedShop } from "@/lib/sections/remote";
import "server-only";
import { prisma } from "@/lib/db";
import { getBusinessScope } from "@/lib/business-scope";
import { getEtsy } from "@/lib/etsy";
import type { EtsyApi } from "@/lib/etsy";
import type { EtsyListingState, EtsyShopListing } from "@/lib/etsy/types";
import { LOCAL_STATES, upsertFromEtsy } from "./listings";
import { notify } from "@/lib/notifications/service";

const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

/** Senkron sonucunu ust cubuk bildirimlerine yazar (yeni, Etsy'de degisen, Etsy'de bulunamayan ilanlar). */
async function notifySyncSummary(s: { created: number; updated: number; missing: number }): Promise<void> {
  if (s.created > 0) await notify({ kind: "listingsNew", vars: { count: s.created }, href: "/listings?origin=imported" });
  if (s.updated > 0) await notify({ kind: "listingsChanged", vars: { count: s.updated }, href: "/listings" });
  if (s.missing > 0) await notify({ kind: "listingsMissing", vars: { count: s.missing }, href: "/settings#sync", dedupeKey: `missing:${dayKey()}:${s.missing}` });
}

// Etsy'den TUM ilanlari okuyup yerel aynayi gunceller. Etsy'ye HICBIR yazma yapmaz: yalniz getShopListings kullanilir.

/** Etsy'nin getListingsByShop'un kabul ettigi tum durumlar. */
export const SYNC_STATES: readonly EtsyListingState[] = ["active", "draft", "inactive", "sold_out", "expired"];
const PAGE_LIMIT = 100;

export type SyncSummary = {
  created: number;
  updated: number;
  appStatusUpdated: number;
  /** Su an "Etsy'de bulunamadi" isaretli ilan sayisi */
  missing: number;
  unchanged: number;
  durationMs: number;
  /** En fazla 20 adet */
  missingListings: { id: string; title: string; etsyListingId: string }[];
};

export type LocalRef = { id: string; origin: string; etsyCreatedAt: Date | null; state: string; etsyMissingAt: Date | null };
export type SyncAction = "upsert-imported" | "status-only";

/** Saf siniflandirma: uygulamanin Etsy'de olusturdugu ilan yalniz durum alanlarini gunceller; digerleri tam upsert. */
export function classifyListing(local: LocalRef | undefined): SyncAction {
  return local && local.origin === "app" && local.etsyCreatedAt !== null ? "status-only" : "upsert-imported";
}

export function normalizeState(state: string): string {
  return LOCAL_STATES.has(state) ? state : "inactive";
}

/** Surec ici es zamanli calisma korumasi (HMR'de de korunsun diye globalThis). */
const g = globalThis as unknown as { __etsySyncLocks?: Set<string> };

export class SyncAlreadyRunningError extends Error {
  constructor() {
    super("Sync already in progress. Wait for it to finish.");
    this.name = "SyncAlreadyRunningError";
  }
}

/** Yalniz okuma yuzeyi: testlerde sahte bir API verilebilir. */
export type ReadOnlyEtsyApi = Pick<EtsyApi, "getShopListings">;

export async function runSyncAll(api: ReadOnlyEtsyApi): Promise<SyncSummary> {
  const started = Date.now();
  const locals = await prisma.listing.findMany({
    where: { etsyListingId: { not: null } },
    select: { id: true, etsyListingId: true, origin: true, etsyCreatedAt: true, state: true, etsyMissingAt: true },
  });
  const byEtsyId = new Map<string, LocalRef>();
  for (const l of locals) if (l.etsyListingId) byEtsyId.set(l.etsyListingId, l);

  const seen = new Set<string>();
  let created = 0;
  let updated = 0;
  let appStatusUpdated = 0;
  let unchanged = 0;

  // Validate every page before touching the mirror. A later failed or
  // foreign page must not leave the earlier pages applied to this shop.
  const { shop } = await selectedShop();
  const incoming: EtsyShopListing[] = [];
  for (const state of SYNC_STATES) {
    for (let offset = 0; ; offset += PAGE_LIMIT) {
      const page = await api.getShopListings({ state, limit: PAGE_LIMIT, offset });
      if (!Array.isArray(page.results) || !Number.isSafeInteger(page.count) || page.count < 0 ||
          (page.results.length < PAGE_LIMIT && offset + page.results.length < page.count)) {
        throw new Error("Incomplete listing response.");
      }
      for (const row of page.results) {
        if (String(row.shop_id) !== shop.etsyShopId || !Number.isSafeInteger(row.listing_id) || row.listing_id <= 0) {
          throw new Error("Listing does not belong to the selected shop.");
        }
        incoming.push(row);
      }
      if (offset + page.results.length >= page.count) break;
    }
  }
  for (const r of incoming) {
    const key = String(r.listing_id);
    if (seen.has(key)) continue;
    seen.add(key);
    const local = byEtsyId.get(key);
    if (classifyListing(local) === "status-only" && local) {
      const nextState = normalizeState(r.state);
      const changed = local.state !== nextState || local.etsyMissingAt !== null;
      await prisma.listing.update({
        where: { id: local.id },
        data: { state: nextState, lastSyncedAt: new Date(), etsyMissingAt: null },
      });
      if (changed) appStatusUpdated++;
      else unchanged++;
    } else {
      const existed = await upsertFromEtsy(r);
      if (existed) updated++;
      else created++;
    }
  }

  const now = new Date();
  const absentIds = locals.filter((l) => l.etsyListingId && !seen.has(l.etsyListingId) && l.etsyMissingAt === null).map((l) => l.id);
  if (absentIds.length > 0) {
    await prisma.listing.updateMany({ where: { id: { in: absentIds } }, data: { etsyMissingAt: now } });
  }
  const missingRows = await prisma.listing.findMany({
    where: { etsyMissingAt: { not: null }, etsyListingId: { not: null } },
    select: { id: true, title: true, etsyListingId: true },
    orderBy: { etsyMissingAt: "desc" },
  });

  return {
    created,
    updated,
    appStatusUpdated,
    missing: missingRows.length,
    unchanged,
    durationMs: Date.now() - started,
    missingListings: missingRows.slice(0, 20).map((m) => ({ id: m.id, title: m.title, etsyListingId: m.etsyListingId as string })),
  };
}

export async function syncAllListingsFromEtsy(): Promise<SyncSummary> {
  const { workspaceId, shopRecordId } = await getBusinessScope();
  const key = JSON.stringify([workspaceId, shopRecordId]);
  const locks = g.__etsySyncLocks ??= new Set<string>();
  if (locks.has(key)) throw new SyncAlreadyRunningError();
  locks.add(key);
  try {
    const summary = await runSyncAll(await getEtsy());
    await notifySyncSummary(summary);
    return summary;
  } finally {
    locks.delete(key);
  }
}
