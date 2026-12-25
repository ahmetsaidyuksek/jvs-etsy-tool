import { getLocale } from "@/lib/i18n/server";
import { shopVariationSettings } from "@/lib/profiles/variation-service";
import { ShopSelection } from "./shop-selection";

export async function ShopVariations({ profileId, expectedShop }: { profileId: string; expectedShop: string }) {
  const view = await shopVariationSettings(profileId, expectedShop);
  if (!view.model.variations.length && !view.pending && !view.local) return null;
  return <ShopSelection key={view.revision} locale={await getLocale()} profileId={profileId} expectedShop={expectedShop} view={view}/>;
}
