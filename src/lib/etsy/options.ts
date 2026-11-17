// Etsy secenekleri icin client ve server tarafinda ortak, saf yardimcilar.
// "server-only" icermez; Etsy'ye erisen loadEtsyOptions() ise src/lib/etsy/load-options.ts icindedir.
import type { EtsySellerTaxonomyNode } from "@/lib/etsy/types";
import type { ListingState, SyncStatus, WhenMade, WhoMade } from "@/lib/listing-types";

export type Option = { value: string; label: string };
export type TaxonomyOption = { id: number; path: string };

export const WHO_MADE_LABELS: Record<WhoMade, string> = {
  i_did: "Ben yaptım",
  someone_else: "Başka bir şirket veya kişi (üretim ortağı)",
  collective: "Ortak çalıştığım ekip",
};

export const LISTING_STATE_LABELS: Record<ListingState, string> = {
  draft: "Taslak",
  active: "Aktif",
  inactive: "Pasif",
  sold_out: "Tükendi",
  expired: "Süresi doldu",
};

export const SYNC_STATUS_LABELS: Record<SyncStatus, string> = {
  local: "Yerel",
  synced: "Senkron",
  dirty: "Değişti",
  error: "Hata",
};

export function whenMadeLabel(v: WhenMade | string): string {
  if (v === "made_to_order") return "Siparişe göre üretilir";
  if (v === "before_2000") return "2000 öncesi";
  if (v === "before_1700") return "1700 öncesi";
  if (/^\d{4}_\d{4}$/.test(v)) return v.replace("_", "–");
  return v.replace("_", " ");
}

/** Hiyerarsik kategori agacini "Ust > Alt" yollarina duzlestirir. */
export function flattenTaxonomy(nodes: EtsySellerTaxonomyNode[], parents: string[] = []): TaxonomyOption[] {
  return nodes.flatMap((n) => {
    const path = [...parents, n.name];
    return [{ id: n.id, path: path.join(" > ") }, ...flattenTaxonomy(n.children ?? [], path)];
  });
}
