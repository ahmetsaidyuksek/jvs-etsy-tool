import "server-only";
import { getEtsy } from "@/lib/etsy";
import {
  flattenTaxonomy,
  parseTaxonomyProperties,
  type Option,
  type TaxonomyOption,
  type TaxonomyPropertyOption,
} from "@/lib/etsy/options";
import type { DefaultHints } from "@/components/listings/form-values";
import type { ListingDefaults } from "@/lib/settings";

export type EtsyOptions = {
  shippingProfiles: Option[];
  returnPolicies: Option[];
  productionPartners: Option[];
  readinessStates: Option[];
  taxonomy: TaxonomyOption[];
  /** Etsy'den alinamadiysa Turkce hata mesaji; listeler bos doner. */
  error: string | null;
};

/**
 * Form icin Etsy seçeneklerini yükler. Bağlantı yoksa veya bir hata olursa
 * hata mesajı ile birlikte boş listeler döner; form yine çalışır.
 */
export async function loadEtsyOptions(): Promise<EtsyOptions> {
  try {
    const api = await getEtsy();
    const [shipping, returns, partners, taxonomy, readiness] = await Promise.all([
      api.getShippingProfiles(),
      api.getReturnPolicies(),
      api.getProductionPartners(),
      api.getSellerTaxonomyNodes(),
      api.getReadinessStateDefinitions().catch(() => []),
    ]);
    return {
      shippingProfiles: shipping.map((s) => ({ value: String(s.shipping_profile_id), label: s.title })),
      returnPolicies: returns.map((r) => ({
        value: String(r.return_policy_id),
        label: r.accepts_returns
          ? `İade kabul edilir${r.return_deadline ? ` (${r.return_deadline} gün)` : ""}`
          : "İade kabul edilmez",
      })),
      productionPartners: partners.map((p) => ({ value: String(p.production_partner_id), label: p.partner_name })),
      readinessStates: readiness.map((r) => ({
        value: String(r.readiness_state_id),
        label: `${r.readiness_state === "ready_to_ship" ? "Gönderime hazır" : "Siparişe göre"} · ${r.min_processing_time}-${r.max_processing_time} ${r.processing_time_unit === "weeks" ? "hafta" : "gün"}`,
      })),
      taxonomy: flattenTaxonomy(taxonomy),
      error: null,
    };
  } catch (err) {
    return {
      shippingProfiles: [],
      returnPolicies: [],
      productionPartners: [],
      readinessStates: [],
      taxonomy: [],
      error: err instanceof Error && err.message ? err.message : "Bilinmeyen hata",
    };
  }
}

/** Ayarlardaki varsayilanlarin okunabilir adlari (form ipucu olarak gosterilir). */
export function buildDefaultHints(defaults: ListingDefaults, options: EtsyOptions): DefaultHints {
  const nameOf = (list: Option[], id: string | null) => {
    if (!id) return null;
    return list.find((o) => o.value === id)?.label ?? `#${id}`;
  };
  return {
    shipping: nameOf(options.shippingProfiles, defaults.shippingProfileId),
    returnPolicy: nameOf(options.returnPolicies, defaults.returnPolicyId),
    taxonomy: defaults.taxonomyId
      ? (options.taxonomy.find((t) => t.id === defaults.taxonomyId)?.path ?? `#${defaults.taxonomyId}`)
      : null,
    partners: defaults.productionPartnerIds.map((id) => nameOf(options.productionPartners, id) ?? `#${id}`),
  };
}

export type TaxonomyPropertiesResult =
  | { ok: true; properties: TaxonomyPropertyOption[] }
  | { ok: false; error: string };

/** Kategorinin ozelliklerini Etsy'den (yalnizca GET) yukler. */
export async function loadTaxonomyProperties(taxonomyId: number): Promise<TaxonomyPropertiesResult> {
  try {
    const api = await getEtsy();
    return { ok: true, properties: parseTaxonomyProperties(await api.getTaxonomyNodeProperties(taxonomyId)) };
  } catch (err) {
    return { ok: false, error: err instanceof Error && err.message ? err.message : "Bilinmeyen hata" };
  }
}
