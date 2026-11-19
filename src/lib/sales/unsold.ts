// "Satmayanlar": son N gunde hic satmayan aktif ilanlar ve SKU'lar. Saf.
import type { ListingRef } from "./match";

export const UNSOLD_WINDOWS = [30, 60, 90, 180] as const;
export const DEFAULT_UNSOLD_DAYS = 60;
export const parseUnsoldDays = (v: string | undefined): number => {
  const n = Number(v);
  return (UNSOLD_WINDOWS as readonly number[]).includes(n) ? n : DEFAULT_UNSOLD_DAYS;
};

const DAY_MS = 86_400_000;

export type UnsoldListing = {
  id: string;
  title: string;
  sku: string | null;
  skuCode: string | null;
  sectionName: string | null;
  ageDays: number;
  etsyListingId: string | null;
};
export type UnsoldSku = { skuCode: string; sectionName: string | null; listingCount: number; ageDays: number };

/**
 * `soldListingIds`: pencerede satisi olan yerel ilan kimlikleri; `soldSkuCodes`: pencerede satisi olan SKU kodlari.
 * Yalnizca aktif ilanlar (uygulama + iceri aktarilan) degerlendirilir. Yas = ilanin baslangicindan bugune gun.
 * SKU yasi = o SKU'nun aktif ilanlarinin en eskisi. Listeler en uzun suredir satmayan ustte.
 */
export function findUnsold(args: {
  listings: readonly ListingRef[];
  soldListingIds: ReadonlySet<string>;
  soldSkuCodes: ReadonlySet<string>;
  nowMs: number;
}): { listings: UnsoldListing[]; skus: UnsoldSku[] } {
  const age = (l: ListingRef) => Math.max(0, Math.floor((args.nowMs - l.startedAt.getTime()) / DAY_MS));
  const active = args.listings.filter((l) => l.state === "active");
  const listings = active
    .filter((l) => !args.soldListingIds.has(l.id))
    .map((l) => ({
      id: l.id,
      title: l.title,
      sku: l.sku,
      skuCode: l.skuCode,
      sectionName: l.sectionName,
      ageDays: age(l),
      etsyListingId: l.etsyListingId,
    }))
    .sort((a, b) => b.ageDays - a.ageDays || a.title.localeCompare(b.title));

  const bySku = new Map<string, UnsoldSku>();
  for (const l of active) {
    if (!l.skuCode || args.soldSkuCodes.has(l.skuCode)) continue;
    const cur = bySku.get(l.skuCode);
    const a = age(l);
    if (cur) {
      cur.listingCount += 1;
      cur.ageDays = Math.max(cur.ageDays, a);
    } else bySku.set(l.skuCode, { skuCode: l.skuCode, sectionName: l.sectionName, listingCount: 1, ageDays: a });
  }
  const skus = [...bySku.values()].sort((a, b) => b.ageDays - a.ageDays || a.skuCode.localeCompare(b.skuCode));
  return { listings, skus };
}
