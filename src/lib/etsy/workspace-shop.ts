import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { WORKSPACE_ETSY_SHOP_KEY, WorkspaceShopError } from "@/lib/workspace";

export const CONNECTION_ID = "default";

type Db = Pick<Prisma.TransactionClient, "setting" | "etsyConnection" | "listing" | "listingProfile" | "section" | "saleOrder" | "adsSpend" | "trashEntry">;
export function isShopId(id: unknown): id is string {
  return typeof id === "string" && /^[1-9][0-9]{0,18}$/.test(id);
}

export async function boundShopId(db: Db = prisma): Promise<string | null> {
  const row = await db.setting.findUnique({ where: { key: WORKSPACE_ETSY_SHOP_KEY } });
  if (!row) return null;
  if (!isShopId(row.value)) throw new WorkspaceShopError("shopUnknown");
  return row.value;
}

// An installation disconnected before this feature may still contain shop data.
// Without a recorded shop identity we must not silently attach a different shop.
async function hasLegacyShopData(db: Db): Promise<boolean> {
  const [listing, profile, section, order, ads, trash, defaults] = await Promise.all([
    db.listing.findFirst({ where: { OR: [{ etsyListingId: { not: null } }, { origin: "imported" }, {shippingProfileId: {not: null}}, {returnPolicyId: {not: null}}, {readinessStateId: {not: null}}, {productionPartnerIds: {not: "[]"}}] }, select: { id: true } }),
    db.listingProfile.findFirst({ where: { OR: [{shippingProfileId: {not: null}}, {returnPolicyId: {not: null}}, {readinessStateId: {not: null}}, {productionPartnerIds: {not: "[]"}}] }, select: { id: true } }),
    db.section.findFirst({ where: { OR: [{ etsySectionId: { not: null } }, { origin: "imported" }] }, select: { id: true } }),
    db.saleOrder.findFirst({ select: { id: true } }),
    db.adsSpend.findFirst({ select: { id: true } }),
    db.trashEntry.findFirst({ where: { OR: [
      { snapshot: { contains: '"etsyListingId":"' } }, { snapshot: { contains: '"etsySectionId":"' } },
      { etsyDraftsDeleted: { not: "[]" } },
    ] }, select: { id: true } }),
    db.setting.findFirst({ where: { key: { in: ["default_shipping_profile_id", "default_return_policy_id", "default_readiness_state_id", "default_production_partner_ids"] }, value: { notIn: ["", "[]", "null"] } }, select: { key: true } }),
  ]);
  return Boolean(listing || profile || section || order || ads || trash || defaults);
}

// Use the existing trusted connection when upgrading an older installation.
// The settings record survives disconnect, and no catalog/listing row is changed.
export async function claimWorkspaceShop(db: Db, requestedShopId: string | null): Promise<string> {
  if (!isShopId(requestedShopId)) throw new WorkspaceShopError("noShop");
  const bound = await boundShopId(db);
  const current = await db.etsyConnection.findUnique({ where: { id: CONNECTION_ID }, select: { shopId: true } });
  if (bound && bound !== requestedShopId) throw new WorkspaceShopError("shopMismatch");
  if (current?.shopId && current.shopId !== requestedShopId) throw new WorkspaceShopError("shopMismatch");
  if (!bound && !current?.shopId && await hasLegacyShopData(db)) throw new WorkspaceShopError("shopUnknown");
  if (!bound) {
    const row = await db.setting.upsert({
      where: { key: WORKSPACE_ETSY_SHOP_KEY },
      create: { key: WORKSPACE_ETSY_SHOP_KEY, value: requestedShopId },
      update: {},
    });
    if (row.value !== requestedShopId) throw new WorkspaceShopError("shopMismatch");
  }
  return requestedShopId;
}
