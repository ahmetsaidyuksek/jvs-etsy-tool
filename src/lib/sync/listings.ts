import "server-only";
import { prisma } from "@/lib/db";
import { getEtsy, EtsyApiError } from "@/lib/etsy";
import type { EtsyListingState, EtsyShopListing } from "@/lib/etsy/types";
import { ETSY_WRITES_DISABLED_MESSAGE, ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";
import { IMPORTED_LISTING_MESSAGE } from "@/lib/etsy/ownership-core";
import { SyncError } from "./errors";
import { realMediaSource } from "./media";
import { buildPushPlan, describeError as describePushError, runPush, type PushDeps, type PushPlan } from "./push";

export { SyncError };

function toEtsyId(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function describeError(err: unknown): string {
  return describePushError(err);
}

/**
 * Magazadan iceri aktarilan ilana Etsy'de yazma/silme KALICI olarak yasaktir. Hicbir yerel degisiklik yapmadan,
 * Etsy istemcisine hic ulasmadan reddeder (istemci katmaninda ayrica ikinci bir sahiplik kilidi vardir).
 */
async function assertNotImported(localId: string): Promise<void> {
  const row = await prisma.listing.findUnique({ where: { id: localId }, select: { origin: true } });
  if (row?.origin === "imported") throw new SyncError(IMPORTED_LISTING_MESSAGE);
}

async function realDeps(): Promise<PushDeps> {
  const api = await getEtsy();
  const conn = await prisma.etsyConnection.findUnique({ where: { id: "default" }, select: { shopId: true } });
  return { api, media: realMediaSource, shopId: conn?.shopId ?? null };
}

/**
 * Ilani Etsy'ye TASLAK olarak gonderir (adim adim; bkz. push.ts). Hicbir zaman "state" gondermez.
 * Yazma kilidi kapaliyken yerel kaydin durumunu da degistirmeden reddeder.
 */
export async function pushListingToEtsy(localId: string): Promise<void> {
  await assertNotImported(localId);
  if (!ETSY_WRITES_ENABLED) throw new SyncError(ETSY_WRITES_DISABLED_MESSAGE);
  try {
    await runPush(localId, await realDeps());
  } catch (err) {
    if (err instanceof SyncError) throw err;
    const message = describeError(err);
    await prisma.listing.update({ where: { id: localId }, data: { syncStatus: "error", syncError: message.slice(0, 600) } }).catch(() => undefined);
    throw new SyncError(message);
  }
}

/** Deneme: Etsy'ye ne gidecek (yazma kilidi acik olmasa da calisir; yalniz okuma yapar). */
export async function previewPushPlan(localId: string): Promise<PushPlan> {
  return buildPushPlan(localId, await realDeps());
}

export async function deleteListingOnEtsy(localId: string): Promise<void> {
  await assertNotImported(localId);
  if (!ETSY_WRITES_ENABLED) throw new SyncError(ETSY_WRITES_DISABLED_MESSAGE);
  const listing = await prisma.listing.findUnique({ where: { id: localId } });
  if (!listing) throw new SyncError("İlan bulunamadı.");
  const etsyId = toEtsyId(listing.etsyListingId);
  if (!etsyId) throw new SyncError("Bu ilan Etsy'ye gönderilmemiş.");
  try {
    const api = await getEtsy();
    try {
      await api.deleteListing(etsyId);
    } catch (err) {
      if (!(err instanceof EtsyApiError && err.status === 404)) throw err;
    }
  } catch (err) {
    throw err instanceof SyncError ? err : new SyncError(describeError(err));
  }
  await prisma.$transaction([
    prisma.listingImage.updateMany({ where: { listingId: localId }, data: { etsyImageId: null } }),
    prisma.listing.update({
      where: { id: localId },
      data: { etsyListingId: null, etsyCreatedAt: null, syncStatus: "local", syncError: null, lastSyncedAt: null, state: "draft" },
    }),
  ]);
}

const LOCAL_STATES = new Set(["draft", "active", "inactive", "sold_out", "expired"]);

export async function importListingsFromEtsy(opts: {
  states: EtsyListingState[];
}): Promise<{ created: number; updated: number }> {
  const api = await getEtsy();
  let created = 0;
  let updated = 0;

  for (const state of opts.states) {
    const limit = 100;
    for (let offset = 0; ; offset += limit) {
      const page = await api.getShopListings({ state, limit, offset });
      for (const r of page.results) {
        const existed = await upsertFromEtsy(r);
        if (existed) updated++;
        else created++;
      }
      if (page.results.length < limit || offset + limit >= page.count) break;
    }
  }
  return { created, updated };
}

/** @returns true ise kayit zaten vardi (guncellendi) */
export async function upsertFromEtsy(r: EtsyShopListing): Promise<boolean> {
  const etsyListingId = String(r.listing_id);
  const data = {
    title: r.title,
    description: r.description || "-",
    price: Math.round((r.price.amount / r.price.divisor) * 100),
    currencyCode: r.price.currency_code,
    quantity: r.quantity,
    sku: r.skus?.[0] ?? null,
    tags: JSON.stringify(r.tags ?? []),
    materials: JSON.stringify(r.materials ?? []),
    origin: "imported" as const,
    state: LOCAL_STATES.has(r.state) ? r.state : "inactive",
    taxonomyId: r.taxonomy_id ?? null,
    whoMade: r.who_made,
    whenMade: r.when_made,
    isSupply: r.is_supply,
    isDigital: r.type === "download",
    productionPartnerIds: JSON.stringify((r.production_partner_ids ?? []).map(String)),
    shippingProfileId: r.shipping_profile_id ? String(r.shipping_profile_id) : null,
    returnPolicyId: r.return_policy_id ? String(r.return_policy_id) : null,
    syncStatus: "synced",
    syncError: null,
    lastSyncedAt: new Date(),
  };
  const images = [...(r.images ?? [])]
    .sort((a, b) => a.rank - b.rank)
    .map((i) => ({
      url: i.url_fullxfull || i.url_570xN,
      etsyImageId: String(i.listing_image_id),
      rank: i.rank,
      altText: i.alt_text ?? null,
    }));

  const existing = await prisma.listing.findUnique({
    where: { etsyListingId },
    select: { id: true, origin: true, etsyCreatedAt: true },
  });
  if (existing) {
    // Uygulamanin kendi olusturdugu ilan (etsyCreatedAt dolu) tekrar okunsa bile "app" kalir; digerleri "imported" olur.
    const appCreated = existing.origin === "app" && existing.etsyCreatedAt !== null;
    await prisma.$transaction([
      prisma.listingImage.deleteMany({ where: { listingId: existing.id } }),
      prisma.listing.update({
        where: { id: existing.id },
        data: { ...data, ...(appCreated ? { origin: "app" as const } : {}), images: { create: images } },
      }),
    ]);
    return true;
  }
  await prisma.listing.create({ data: { ...data, etsyListingId, images: { create: images } } });
  return false;
}
