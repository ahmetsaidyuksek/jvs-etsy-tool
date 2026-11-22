/** Ilan formu: dogrulama hata anahtarlarini sekmelere esler. */

export type ListingTabId = "temel" | "etiketler" | "etsy" | "varyasyonlar" | "gorseller";

export const LISTING_TAB_ORDER: ListingTabId[] = ["temel", "etiketler", "etsy", "varyasyonlar", "gorseller"];

const FIELD_TAB: Record<string, ListingTabId> = {
  title: "temel",
  description: "temel",
  price: "temel",
  quantity: "temel",
  sku: "temel",
  state: "temel",
  tags: "etiketler",
  materials: "etiketler",
  styles: "etiketler",
  variations: "varyasyonlar",
  pricing: "varyasyonlar",
  images: "gorseller",
};

export function listingTabForErrorKey(key: string): ListingTabId {
  const top = key.split(".")[0] ?? "";
  return FIELD_TAB[top] ?? (top ? "etsy" : "temel");
}

export function listingErrorCounts(errors: Readonly<Record<string, string>>): Partial<Record<ListingTabId, number>> {
  const out: Partial<Record<ListingTabId, number>> = {};
  for (const key of Object.keys(errors)) {
    if (key.includes(".")) continue;
    const tab = listingTabForErrorKey(key);
    out[tab] = (out[tab] ?? 0) + 1;
  }
  return out;
}
