import "server-only";
import { createHash } from "node:crypto";
import type { AuthSession } from "@/lib/auth/store";
import { prisma } from "@/lib/db";
import { fetchShopInfo, mapShopView, type ShopRecord } from "./scoped-shop";
import { fetchListingCounts, scanShopReceipts, type DashboardRange, type DashboardMetrics } from "./dashboard-metrics";

// In-process only. Keep aggregates, never raw Etsy payloads, buyer data or credentials.
// The shop connector must run on every request, including hits and concurrent readers.
const TTL_MS = 30_000;
const MAX_ENTRIES = 192;

function memo<T>(complete: (value: T) => boolean) {
  // Drop settled promises so the originating async request context is not retained.
  type Entry = { expires: number; value: T } | { expires: number; pending: Promise<T> };
  const entries = new Map<string, Entry>();
  return async (key: string, load: () => Promise<T>): Promise<T> => {
    const now = Date.now();
    const hit = entries.get(key);
    if (hit && hit.expires > now) return "value" in hit ? hit.value : hit.pending;
    for (const [id, entry] of entries) {
      if (entry.expires <= now) entries.delete(id);
    }
    if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value!);
    const entry = { expires: now + TTL_MS, pending: load() };
    entries.set(key, entry);
    try {
      const value = await entry.pending;
      if (entries.get(key) === entry && complete(value) && entry.expires > Date.now()) {
        entries.set(key, { expires: entry.expires, value });
      }
      return value;
    } finally {
      if (entries.get(key) === entry) entries.delete(key);
    }
  };
}

const shopInfo = memo<DashboardMetrics["info"]>(v => v.currency !== null && v.active !== null);
const listings = memo<Awaited<ReturnType<typeof fetchListingCounts>>>(v => v.totalListings !== null);
const sales = memo<NonNullable<DashboardMetrics["receipts"]>>(v => v.complete && v.moneyComplete);

export async function loadDashboardMetrics(session: AuthSession, shops: ShopRecord[], range: DashboardRange) {
  const managed = shops.filter(s => s.source === "managed").map(s => s.id);
  // A disconnected credential must invalidate a hit even when its registry row survives.
  const versions = new Map<string, number>();
  if (managed.length) {
    const records = await prisma.authWorkspaceShopCredential.findMany({
      where: {
        shopRecordId: { in: managed },
        shop: { workspaceId: session.workspaceId, source: "managed", archivedAt: null },
      },
      select: { shopRecordId: true, updatedAt: true },
    });
    for (const record of records) versions.set(record.shopRecordId, record.updatedAt.getTime());
  }

  return mapShopView(session, shops, async (api, shop) => {
    const revision = versions.get(shop.id);
    if (shop.source === "managed" && revision === undefined) throw new Error("Shop disconnected");
    const key = createHash("sha256").update(JSON.stringify([
      session.workspaceId, session.accountId, session.version, session.tokenHash, session.legacyAccess,
      shop.id, shop.source, shop.etsyShopId, shop.updatedAt.getTime(), revision,
    ])).digest("hex");
    const info = await shopInfo(key, () => fetchShopInfo(api, shop));
    const period = JSON.stringify([key, range.from, range.to, info.currency]);
    const [counts, receipts] = await Promise.all([
      listings(key, () => fetchListingCounts(api, info)),
      sales(period, () => scanShopReceipts(api, shop, info.currency, range)).catch(() => null),
    ]);
    return { info, ...counts, receipts };
  });
}
