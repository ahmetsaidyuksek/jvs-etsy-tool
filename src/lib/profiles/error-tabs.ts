/** Profil formu: dogrulama hata anahtarlarini sekmelere esler (rozet sayisi + ilk hatali sekme). */

export type ProfileTabId = "genel" | "varyasyonlar" | "kisisellestirme" | "etsy" | "ozellikler" | "ek-alanlar" | "gorseller";

const FIELD_TAB: Record<string, ProfileTabId> = {
  name: "genel",
  description: "genel",
  quantity: "genel",
  notes: "genel",
  isActive: "genel",
  price: "varyasyonlar",
  baseCost: "varyasyonlar",
  buyerShipping: "varyasyonlar",
  variations: "varyasyonlar",
  personalization: "kisisellestirme",
  taxonomyId: "etsy",
  shippingProfileId: "etsy",
  returnPolicyId: "etsy",
  readinessStateId: "etsy",
  productionPartnerIds: "etsy",
  whoMade: "etsy",
  whenMade: "etsy",
  isDigital: "etsy",
  isSupply: "etsy",
  shouldAutoRenew: "etsy",
  isTaxable: "etsy",
  attributes: "ozellikler",
  tags: "ek-alanlar",
  styles: "ek-alanlar",
  materials: "ek-alanlar",
  itemWeight: "ek-alanlar",
  itemWeightUnit: "ek-alanlar",
  itemLength: "ek-alanlar",
  itemWidth: "ek-alanlar",
  itemHeight: "ek-alanlar",
  itemDimensionsUnit: "ek-alanlar",
};

/** Tanimsiz alanlar "genel" sekmesine duser. */
export function tabForErrorKey(key: string): ProfileTabId {
  const top = key.split(".")[0] ?? "";
  return FIELD_TAB[top] ?? "genel";
}

/** Hata kayitlarindaki ust duzey anahtarlari (noktasiz) sekme basina sayar. */
export function errorCountsByTab(errors: Readonly<Record<string, string>>): Partial<Record<ProfileTabId, number>> {
  const out: Partial<Record<ProfileTabId, number>> = {};
  for (const key of Object.keys(errors)) {
    if (key.includes(".")) continue;
    const tab = tabForErrorKey(key);
    out[tab] = (out[tab] ?? 0) + 1;
  }
  return out;
}
