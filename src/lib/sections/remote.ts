import "server-only";
import { z } from "zod";
import { platformPrisma } from "@/lib/db";
import { getBusinessScope, type BusinessShop } from "@/lib/business-scope";
import type { EtsyApi } from "@/lib/etsy/client";

const key = "etsy.sections.v1";
const sectionSchema = z.object({
  id: z.string().regex(/^[1-9][0-9]{0,18}$/),
  title: z.string().trim().min(1).max(255),
});
const snapshotSchema = z.object({
  sections: z.array(sectionSchema),
  fetchedAt: z.iso.datetime(),
});
export type SectionSnapshot = z.infer<typeof snapshotSchema>;

export function validateShopSections(rows: Awaited<ReturnType<EtsyApi["getShopSections"]>>, shopId: string) {
  const ids = new Set<number>();
  return rows.map(row => {
    const id = row.shop_section_id;
    const owner = (row as { shop_id?: number }).shop_id;
    if (!Number.isSafeInteger(id) || ids.has(id) || (owner != null && String(owner) !== shopId)) {
      throw new Error("Invalid Etsy section response");
    }
    ids.add(id);
    return sectionSchema.parse({ id: String(id), title: row.title });
  });
}

export async function readSectionSnapshot(workspaceId: string, shopRecordId: string): Promise<SectionSnapshot | null> {
  const row = await platformPrisma.authWorkspaceShopSetting.findUnique({
    where: { workspaceId_shopRecordId_key: { workspaceId, shopRecordId, key } },
    select: { value: true },
  });
  if (!row) return null;
  return snapshotSchema.parse(JSON.parse(row.value));
}

// A successful zero-row response is a complete snapshot. Failed requests and
// malformed responses must never replace a shop's last successful snapshot.
export async function refreshShopSections(
  workspaceId: string, shop: Pick<BusinessShop, "id" | "etsyShopId">, api: Pick<EtsyApi, "getShopSections">,
): Promise<SectionSnapshot> {
  const target = { workspaceId, shopRecordId: shop.id, key };
  const sections = validateShopSections(await api.getShopSections(), shop.etsyShopId);
  const snapshot = { sections, fetchedAt: new Date().toISOString() };
  const value = JSON.stringify(snapshot);
  await platformPrisma.$transaction(async tx => {
    const active = await tx.authWorkspaceShop.findFirst({
      where: { workspaceId, id: shop.id, archivedAt: null, etsyShopId: shop.etsyShopId },
      select: { id: true },
    });
    if (!active) throw new Error("Inactive shop");
    await tx.authWorkspaceShopSetting.upsert({
      where: { workspaceId_shopRecordId_key: target }, create: { ...target, value }, update: { value },
    });
  });
  return snapshot;
}

export async function selectedShop(expectedId?: string) {
  const { workspaceId, shop, allShops } = await getBusinessScope();
  if (allShops || !shop || (expectedId !== undefined && expectedId !== shop.id)) throw new Error("Select the target shop");
  return { workspaceId, shop };
}
