import "server-only";
import { getEtsy } from "@/lib/etsy";
import { readSectionSnapshot, refreshShopSections, selectedShop, validateShopSections } from "@/lib/sections/remote";
import { defineSyncKind } from "../define";
import { planSectionsEtsy } from "./sections-etsy-plan";

export const sectionsEtsyKind = defineSyncKind({
  async plan() {
    const { workspaceId, shop } = await selectedShop();
    const api = await getEtsy();
    const [snapshot, rows] = await Promise.all([readSectionSnapshot(workspaceId, shop.id), api.getShopSections()]);
    return planSectionsEtsy({
      shopRecordId: shop.id, local: snapshot?.sections ?? null, remote: validateShopSections(rows, shop.etsyShopId),
    });
  },
  async applyItems(_scope, items) {
    const { workspaceId, shop } = await selectedShop();
    if (items.length !== 1 || items[0].id !== "refresh:" + shop.id) throw new Error("Stale section selection");
    await refreshShopSections(workspaceId, shop, await getEtsy());
    return { applied: 1, failed: [], warnings: [] };
  },
});
