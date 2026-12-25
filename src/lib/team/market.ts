import type { EtsyListingState } from "@/lib/etsy/types";
import "server-only";
import { createHash } from "node:crypto";
import type { AuthSession } from "@/lib/auth/store";
import { getBusinessScope } from "@/lib/business-scope";
import { prisma } from "@/lib/db";
import { makeDbTokenStore, CONNECTION_ID } from "@/lib/etsy";
import { RealEtsyApi } from "@/lib/etsy/client";
import { assignedTokenStore } from "@/lib/etsy/shop-registry";
import { ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";
import { OWNER_WORKSPACE_ID } from "@/lib/workspace";
import { refreshShopSections } from "@/lib/sections/remote";
import { recordEtsyListingCreated } from "@/lib/repositories/listings";
import { prepareNewDraft } from "@/lib/sync/push";
import { realMediaSource } from "@/lib/sync/media";
import { withAssigned, readAssigned } from "./delegate";
import type { Permission } from "./permissions";

const actions = ["sales.buyer", "sections.sync", "sync.preview", "sync.apply", "listings.push"] as const satisfies Permission[];
export type MarketAction = typeof actions[number];
export type MarketReply = {
  result: "blocked" | "buyer" | "empty" | "sections" | "preview" | "applied" | "simulated" | "ready" | "created";
  info?: string;
  count?: number;
  confirmation?: string;
  batch?: {
    state: EtsyListingState;
    page: number;
    pages: number;
    total: number;
    first: string;
    last: string;
    changes: { id: string; from: string }[];
  };
};

function deny(): never { throw Error("Market operation unavailable"); }

async function target(permission: MarketAction) {
  const scope = await getBusinessScope();
  const { shop, delegated, workspaceId } = scope;
  if (!shop || scope.session || scope.system || scope.allShops || !delegated ||
      shop.id !== scope.shopRecordId || delegated.permission !== permission || !delegated.keys.includes(permission)) deny();
  const verify = async () => {
    if (await getBusinessScope() !== scope) deny();
    await delegated.recheck();
  };
  await verify();
  const store = await (async () => {
    if (shop.source === "managed") return assignedTokenStore();
    if (shop.source !== "legacy" || workspaceId !== OWNER_WORKSPACE_ID) deny();
    const conn = await prisma.etsyConnection.findUniqueOrThrow({
      where: { id: CONNECTION_ID, shopId: shop.etsyShopId }, select: { userId: true },
    });
    // makeDbTokenStore also checks the surviving legacy shop binding on each read.
    const legacy = makeDbTokenStore(shop.etsyShopId, conn.userId);
    return {
      async load() { await verify(); return legacy.load(); },
      async save(tokens: Parameters<typeof legacy.save>[0]) { await verify(); return legacy.save(tokens); },
    };
  })();
  return { api: new RealEtsyApi(store, shop.etsyShopId), shop, verify, workspaceId };
}

type Target = Awaited<ReturnType<typeof target>>;
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function statusPlan<T extends { etsyListingId: string | null; state: string }>(shopId: string, rows: T[],
  remote: { shop_id: number; listing_id: number; state: string }[], state: string) {
  const ids = new Set<string>();
  for (const entry of remote) {
    const id = String(entry.listing_id);
    if (String(entry.shop_id) !== shopId || !Number.isSafeInteger(entry.listing_id) ||
        entry.listing_id < 1 || ids.has(id) || entry.state !== state) deny();
    ids.add(id);
  }
  return rows.filter(row => row.etsyListingId && ids.has(row.etsyListingId) && row.state !== state);
}

const pageSize = 50;
const states: readonly EtsyListingState[] = ["active", "inactive", "draft", "expired", "sold_out"];
type Batch = NonNullable<MarketReply["batch"]>;
type PullOptions = { state: string; direction: string; previous?: Batch };

export function pullPage({ state, direction, previous }: PullOptions) {
  const selected = states.find(item => item === state);
  if (!selected || !["first", "previous", "next", "apply"].includes(direction)) deny();
  if (direction === "first") return { state: selected, page: 1 };
  if (!previous || previous.state !== selected || !Number.isSafeInteger(previous.page)) deny();
  const page = previous.page + (direction === "next" ? 1 : direction === "previous" ? -1 : 0);
  if (!Number.isSafeInteger(page) || page < 1 || page > previous.pages || !Number.isSafeInteger(page * pageSize)) deny();
  return { state: selected, page };
}

// Overlap the adjacent boundary when paging. A changed count or a moved
// boundary invalidates navigation instead of silently skipping listings.
export function validateBatch(page: number, direction: string, previous: Batch | undefined, total: number, ids: string[]) {
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(total) || total < 0 || (previous && direction !== "first" && previous.total !== total)) deny();
  if (direction === "next" && ids[0] !== previous?.last) deny();
  if (direction === "previous" && ids.at(-1) !== previous?.first) deny();
  const result = ids.slice(direction === "next" ? 1 : 0, direction === "previous" ? -1 : undefined);
  if (result.length !== Math.min(pageSize, total - offset)) deny();
  return result;
}

// The local write is status only. Partial pages never mark absent records
// missing, replace listing content, change ownership or modify app drafts.
async function statusPull({ shop, api, verify }: Target, apply: boolean, confirmation: string, options: PullOptions): Promise<MarketReply> {
  const { state, page } = pullPage(options);
  const { direction, previous } = options;
  if (apply !== (direction === "apply")) deny();
  const offset = (page - 1) * pageSize;
  const response = await api.getShopListings({
    state, offset: offset - Number(direction === "next"),
    limit: pageSize + Number(direction === "next" || direction === "previous"), includeImages: false,
  });
  statusPlan(shop.etsyShopId, [], response.results, state);
  const ids = validateBatch(page, direction, previous, response.count, response.results.map(r => String(r.listing_id)));
  const rows = await prisma.listing.findMany({
    where: { origin: "imported", etsyListingId: { in: ids } },
    select: { id: true, etsyListingId: true, state: true, updatedAt: true }, orderBy: { id: "asc" },
  });
  const changes = rows.filter(row => row.state !== state);
  const batch: Batch = {
    state, page, pages: Math.max(1, Math.ceil(response.count / pageSize)), total: response.count,
    first: ids[0] ?? "", last: ids.at(-1) ?? "",
    changes: changes.map(row => ({ id: row.etsyListingId!, from: row.state })),
  };
  const fingerprint = digest([shop.id, shop.etsyShopId, state, page, response.count, ids, changes]);
  if (!apply) return { result: "preview", batch, count: changes.length, confirmation: changes.length ? fingerprint : undefined };
  if (!changes.length || confirmation !== fingerprint) deny();
  await verify();
  const count = await prisma.$transaction(async tx => {
    const changed = await tx.listing.updateMany({
      where: { origin: "imported", OR: changes.map(({ id, state, updatedAt, etsyListingId }) => ({ id, state, updatedAt, etsyListingId })) },
      data: { state, etsyMissingAt: null, lastSyncedAt: new Date() },
    });
    if (changed.count !== changes.length) deny();
    return changed.count;
  });
  return { result: "applied", count, batch };
}

async function draft({ shop, api, verify }: Target, id: string, confirmation: string): Promise<MarketReply> {
  const where = { id, origin: "app", state: "draft", etsyListingId: null, etsyCreatedAt: null };
  const listing = await prisma.listing.findFirstOrThrow({
    where, select: { updatedAt: true, syncStatus: true, title: true },
  });
  if (listing.syncStatus === "draft-pending") deny();
  const input = await prepareNewDraft(id, { api, shopId: shop.etsyShopId, media: realMediaSource });
  const fingerprint = digest([shop.id, shop.etsyShopId, id, listing.updatedAt, input]);
  await verify();
  if (!ETSY_WRITES_ENABLED) return { result: "simulated", info: listing.title };
  if (!confirmation) return { result: "ready", info: listing.title, confirmation: fingerprint };
  if (confirmation !== fingerprint || Object.hasOwn(input, "state")) deny();
  // An indeterminate POST must not be silently retried. Retain the reservation
  // until the owner reconciles it if the response was lost or invalid.
  const claim = await prisma.listing.updateMany({
    where: { ...where, updatedAt: listing.updatedAt, syncStatus: listing.syncStatus }, data: { syncStatus: "draft-pending" },
  });
  if (claim.count !== 1) deny();
  await verify();
  const created = await api.createDraftListing(input);
  if (String(created.shop_id) !== shop.etsyShopId || created.state !== "draft" ||
      !Number.isSafeInteger(created.listing_id) || created.listing_id <= 0) deny();
  await recordEtsyListingCreated(id, created.listing_id);
  await prisma.listing.update({ where: { id }, data: { syncStatus: "dirty" } });
  return { result: "created", info: String(created.listing_id) };
}

export async function marketAction(session: AuthSession, id: string, permission: MarketAction, record: string, confirmation: string,
    options: PullOptions = { state: "active", direction: "first" }) {
  if (!actions.includes(permission) || typeof record !== "string" || record.length > 160 ||
      typeof confirmation !== "string" || confirmation.length > 64) deny();
  return withAssigned(session, id, permission, async (access): Promise<MarketReply> => {
    const ctx = await target(permission);
    const { shop, api, verify, workspaceId } = ctx;
    if (access.shopRecordId !== shop.id || access.workspaceId !== workspaceId) deny();
    switch (permission) {
      case "sales.buyer": {
        const order = await prisma.saleOrder.findUniqueOrThrow({ where: { id: record }, select: { id: true } });
        const masked = await api.getMaskedBuyer(order.id);
        await verify();
        return masked ? { result: "buyer", info: masked } : { result: "empty" };
      }
      case "sections.sync": {
        const sections = await api.getShopSections();
        await verify();
        await refreshShopSections(workspaceId, shop, { getShopSections: async () => sections });
        return { result: "sections", count: sections.length };
      }
      case "sync.preview":
      case "sync.apply":
        return statusPull(ctx, permission === "sync.apply", confirmation, options);
      case "listings.push":
        return draft(ctx, record, confirmation);
    }
  });
}

export async function marketChoices(session: AuthSession, id: string, key: "sales.buyer" | "listings.push") {
  return readAssigned(session, id, key, async () => {
    if (key === "sales.buyer") return (await prisma.saleOrder.findMany({
      orderBy: { createdAt: "desc" }, select: { id: true }, take: 100,
    })).map(row => ({ id: row.id, label: "#" + row.id }));
    return (await prisma.listing.findMany({
      where: { origin: "app", state: "draft", etsyListingId: null, etsyCreatedAt: null, syncStatus: { not: "draft-pending" } },
      orderBy: { updatedAt: "desc" }, select: { id: true, title: true }, take: 100,
    })).map(row => ({ id: row.id, label: row.title }));
  });
}
