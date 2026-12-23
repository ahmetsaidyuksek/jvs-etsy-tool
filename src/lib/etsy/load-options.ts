import "server-only";
import { processingLabel } from "@/lib/etsy/processing";
import { getEtsy, getPublicEtsy } from "@/lib/etsy";
import { flattenTaxonomyTree, type TaxonomyTreeNode } from "@/lib/etsy/taxonomy-tree";
import {
  flattenTaxonomy,
  parseTaxonomyProperties,
  type Option,
  type TaxonomyOption,
  type TaxonomyPropertyOption,
} from "@/lib/etsy/options";
import type { DefaultHints } from "@/components/listings/form-values";
import type { ListingDefaults } from "@/lib/settings";
import { getT } from "@/lib/i18n/server";
import { serverError } from "@/lib/i18n/server-errors";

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
  const { t } = await getT();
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
          ? r.return_deadline
            ? t("st.returnAcceptsDays", { days: r.return_deadline })
            : t("st.returnAccepts")
          : t("st.returnRejects"),
      })),
      productionPartners: partners.map((p) => ({ value: String(p.production_partner_id), label: p.partner_name })),
      readinessStates: readiness.map((r) => ({
        value: String(r.readiness_state_id),
        label: processingLabel(r, t),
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
      error: await serverError(err, "st.unknownError", 1000),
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
    return { ok: false, error: await serverError(err, "st.unknownError", 1000) };
  }
}

// Katalog: Etsy kategori listesi (yalnizca okuma). Sunucu belleginde 1 saat tutulur; Etsy bagli degilse bos liste.
let taxonomyCache: { at: number; list: TaxonomyTreeNode[] } | null = null;
let taxonomyRequest: Promise<TaxonomyTreeNode[]> | null = null;

/** Public seller taxonomy: read-only, does not require a connected shop or OAuth token. */
export async function loadTaxonomyTree(force = false): Promise<TaxonomyTreeNode[]> {
  if (!force && taxonomyCache && Date.now() - taxonomyCache.at < 3_600_000) return taxonomyCache.list;
  if (taxonomyRequest) return taxonomyRequest;
  if (!process.env.ETSY_API_KEY) throw new Error("Missing Etsy API key");
  taxonomyRequest = (async () => {
    try {
      const list = flattenTaxonomyTree(await getPublicEtsy().getSellerTaxonomyNodes());
      if (list.length === 0) throw new Error("Empty Etsy seller taxonomy");
      taxonomyCache = { at: Date.now(), list };
      return list;
    } finally {
      taxonomyRequest = null;
    }
  })();
  return taxonomyRequest;
}

export async function loadTaxonomyOptions(): Promise<TaxonomyOption[]> {
  try {
    return (await loadTaxonomyTree()).map(({ id, path }) => ({ id, path }));
  } catch {
    return [];
  }
}
