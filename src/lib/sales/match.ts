// Siparis kalemi -> yerel ilan eslestirme. Saf fonksiyonlar.
// Kural: once Etsy listing_id (Listing.etsyListingId), yoksa Listing.sku (buyuk/kucuk harfsiz tam esitlik).
// Ilandan bolum, SKU kodu ve profil turetilir; ilan yoksa SKU kodunun on ekinden bolum bulunur.
import { parseSkuCode } from "./parse";

export type ListingRef = {
  id: string;
  etsyListingId: string | null;
  sku: string | null;
  /** Bagli Sku kaydinin kodu (ornegin HAL-0001) */
  skuCode: string | null;
  title: string;
  state: string;
  sectionName: string | null;
  profileId: string | null;
  profileName: string | null;
  /** etsyCreatedAt ?? createdAt */
  startedAt: Date;
};

export type ListingIndex = {
  byEtsyId: Map<string, ListingRef>;
  bySku: Map<string, ListingRef>;
  /** Bolum kodu (HAL) -> bolum adi */
  sectionNameByCode: Map<string, string>;
};

export function buildListingIndex(listings: readonly ListingRef[], sections: readonly { code: string; name: string }[] = []): ListingIndex {
  const byEtsyId = new Map<string, ListingRef>();
  const bySku = new Map<string, ListingRef>();
  for (const l of listings) {
    if (l.etsyListingId) byEtsyId.set(l.etsyListingId, l);
    const key = l.sku?.trim().toLowerCase();
    // Ayni SKU birden cok ilanda varsa belirsiz oldugundan ilk kayit korunur.
    if (key && !bySku.has(key)) bySku.set(key, l);
  }
  return { byEtsyId, bySku, sectionNameByCode: new Map(sections.map((s) => [s.code.toUpperCase(), s.name])) };
}

export type TxRef = { etsyListingId: string; sku: string };
export type MatchBy = "etsyListingId" | "sku" | null;

export type Resolved = {
  listing: ListingRef | null;
  by: MatchBy;
  skuCode: string | null;
  sectionName: string | null;
  profileId: string | null;
  profileName: string | null;
};

export function resolveTransaction(idx: ListingIndex, tx: TxRef): Resolved {
  let listing = idx.byEtsyId.get(tx.etsyListingId) ?? null;
  let by: MatchBy = listing ? "etsyListingId" : null;
  if (!listing && tx.sku) {
    listing = idx.bySku.get(tx.sku.trim().toLowerCase()) ?? null;
    if (listing) by = "sku";
  }
  const skuCode = parseSkuCode(tx.sku) ?? listing?.skuCode ?? parseSkuCode(listing?.sku) ?? null;
  const codePrefix = skuCode ? skuCode.slice(0, skuCode.lastIndexOf("-")) : null;
  const sectionName = listing?.sectionName ?? (codePrefix ? (idx.sectionNameByCode.get(codePrefix) ?? null) : null);
  return { listing, by, skuCode, sectionName, profileId: listing?.profileId ?? null, profileName: listing?.profileName ?? null };
}
