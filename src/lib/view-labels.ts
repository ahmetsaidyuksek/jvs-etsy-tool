import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { currentShopState } from "@/lib/etsy/shop-view";
import { getT } from "@/lib/i18n/server";

export async function viewLabels() {
  const { session, shopRecordId, allShops } = await getBusinessScope();
  const { t } = await getT();
  const shops = session ? (await currentShopState(session)).shops : [];
  const names = new Map(shops.filter(s => !s.archivedAt).map(s => [s.id, s.name || "#" + s.etsyShopId]));
  const label = (id: string) => id ? names.get(id) ?? t("shops.unavailable") : t("workspace.workspace");
  return { title: allShops ? t("shops.all") : label(shopRecordId ?? ""), label, allShops };
}
