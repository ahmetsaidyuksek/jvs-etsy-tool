// Etsy secenekleri icin client ve server tarafinda ortak, saf yardimcilar.
// "server-only" icermez; Etsy'ye erisen loadEtsyOptions() ise src/lib/etsy/load-options.ts icindedir.
import type { EtsySellerTaxonomyNode, EtsyTaxonomyProperty } from "@/lib/etsy/types";
import type { TFunction } from "@/lib/i18n/translate";
import type { ListingState, SyncStatus, WhenMade, WhoMade } from "@/lib/listing-types";

export type Option = { value: string; label: string };
export type TaxonomyOption = { id: number; path: string };

export const WHO_MADE_LABELS: Record<WhoMade, string> = {
  i_did: "I did",
  someone_else: "A member of my shop / another company or person (production partner)",
  collective: "A collective I work with",
};

export const LISTING_STATE_LABELS: Record<ListingState, string> = {
  draft: "Draft",
  active: "Active",
  inactive: "Inactive",
  sold_out: "Sold out",
  expired: "Expired",
};

export const SYNC_STATUS_LABELS: Record<SyncStatus, string> = {
  local: "Local",
  synced: "Synced",
  dirty: "Changed",
  error: "Error",
};

export function whenMadeLabel(v: WhenMade | string): string {
  if (v === "made_to_order") return "Made to order";
  if (v === "before_2007") return "Before 2007";
  if (v === "before_1700") return "Before 1700";
  // Etsy'nin kaldırdığı eski değerler (veri düzeltme migration'ı bunları taşır; görünürse elle düzeltilmeli)
  if (v === "before_2000") return "Before 2000 (removed by Etsy)";
  if (v === "2000_2009") return "2000–2009 (removed by Etsy)";
  if (/^\d{4}_\d{4}$/.test(v)) return v.replace("_", "–");
  return v.replace("_", " ");
}

// --- Arayuz katmaninda cevrilmis etiketler (Etsy'ye giden degerler degismez; yalniz gorunen metin) ---

export function whoMadeLabelT(t: TFunction, v: WhoMade): string {
  return t(`profiles.editor.etsy.whoMadeOptions.${v}`);
}

export function whenMadeLabelT(t: TFunction, v: WhenMade | string): string {
  if (v === "made_to_order") return t("profiles.editor.etsy.whenMadeOptions.made_to_order");
  if (v === "before_2007") return t("profiles.editor.etsy.whenMadeOptions.before_2007");
  if (v === "before_1700") return t("profiles.editor.etsy.whenMadeOptions.before_1700");
  if (v === "before_2000") return t("etsyOpts.before2000");
  if (v === "2000_2009") return t("etsyOpts.y2000_2009");
  return whenMadeLabel(v);
}

export function listingStateLabelT(t: TFunction, v: ListingState): string {
  return t(`etsyOpts.state.${v}`);
}

export function syncStatusLabelT(t: TFunction, v: SyncStatus): string {
  return t(`etsyOpts.sync.${v}`);
}

/** Hiyerarsik kategori agacini "Ust > Alt" yollarina duzlestirir. */
export function flattenTaxonomy(nodes: EtsySellerTaxonomyNode[], parents: string[] = []): TaxonomyOption[] {
  return nodes.flatMap((n) => {
    const path = [...parents, n.name];
    return [{ id: n.id, path: path.join(" > ") }, ...flattenTaxonomy(n.children ?? [], path)];
  });
}

// --- Kategori ozellikleri (taxonomy properties) -----------------------------------------

export type TaxonomyPropertyValueOption = { valueId: number; name: string; scaleId: number | null };

export type TaxonomyPropertyOption = {
  propertyId: number;
  name: string;
  required: boolean;
  multivalued: boolean;
  maxValues: number | null;
  scales: { scaleId: number; name: string }[];
  values: TaxonomyPropertyValueOption[];
};

// Beden ve renk ilanda VARYASYON olarak yonetilir; ozellik listesinde gosterilmez.
// TODO(verify): Etsy'de Primary color = 200, Secondary color = 52047899300 (dokumanda sabit liste yok); ad ile elenir.
const VARIATION_PROPERTY_NAMES = /^(size|sizes|color|colour|primary color|secondary color)$/i;

/** GET /seller-taxonomy/nodes/{id}/properties yanitini form icin sadelestirir; Beden/Renk ve ozellik olarak kullanilamayanlar atilir. */
export function parseTaxonomyProperties(raw: EtsyTaxonomyProperty[]): TaxonomyPropertyOption[] {
  const out: TaxonomyPropertyOption[] = [];
  for (const p of raw) {
    if (!p.supports_attributes) continue;
    const label = p.display_name || p.name;
    if (VARIATION_PROPERTY_NAMES.test(label.trim()) || VARIATION_PROPERTY_NAMES.test(p.name.trim())) continue;
    const values: TaxonomyPropertyValueOption[] = [];
    for (const v of p.possible_values ?? []) {
      if (v.value_id == null) continue;
      values.push({ valueId: v.value_id, name: v.name, scaleId: v.scale_id ?? null });
    }
    out.push({
      propertyId: p.property_id,
      name: label,
      required: p.is_required,
      multivalued: p.is_multivalued,
      maxValues: p.max_values_allowed ?? null,
      scales: (p.scales ?? []).map((s) => ({ scaleId: s.scale_id, name: s.display_name })),
      values,
    });
  }
  return out;
}
