import type { ListingInput, PriceMatrixEntry } from "@/lib/listing-types";
import { resolveListingQuestions } from "@/lib/personalization";
import { compatibleColors } from "./colors";
import { buildPriceMatrix, minPriceCents } from "./matrix";
import type { InkTone, PriceVaryOn, ProfileDTO } from "./types";

const NOISE_WORDS = new Set(["final", "copy", "mockup"]);

/** Dosya adindan okunabilir tasarim adi. "spooky-cat_final_v2 (1).png" -> "Spooky Cat" */
export function cleanDesignName(fileName: string): string {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, "");
  const tokens = base
    .replace(/\(\d+\)/g, " ")
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const kept = tokens.filter((t) => {
    const l = t.toLowerCase();
    return !NOISE_WORDS.has(l) && !/^v\d+$/.test(l) && !/^\d+$/.test(l);
  });
  const use = kept.length > 0 ? kept : tokens;
  return use.map((t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()).join(" ");
}

/** Sinirdan uzunsa son kelime siniri korunarak kisaltilir. */
export function truncateAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim();
}

/** Profilin fiyat/varyasyon tarafi: ilan fiyati, Beden x (murekkep tonuna uyan) Renk varyasyonlari ve fiyat matrisi (sent). */
export type ProfilePricing = {
  priceCents: number;
  variations: { propertyName: string; value: string; priceCents: number | null }[];
  priceMatrix: PriceMatrixEntry[];
  /** Profil kipi (null = eski davranis); ilana aynen kopyalanir */
  priceVaryOn: PriceVaryOn | null;
  /** Murekkep tonuna uyan renk sayisi (profilde renk var ama hicbiri uymuyorsa 0) */
  colorCount: number;
};

export type PricingProfile = Pick<
  ProfileDTO,
  "price" | "sizeName" | "sizes" | "colorName" | "colors" | "cellOverrides" | "baseCostCents"
> &
  Partial<Pick<ProfileDTO, "priceVaryOn" | "sizeGroupPrices">>;

export function buildProfilePricing(profile: PricingProfile, inkTone: InkTone | string): ProfilePricing {
  const colors = compatibleColors(profile.colors, inkTone);
  const mode = profile.priceVaryOn ?? null;
  // Degerin kendi fiyati yalnizca eski kipte ve beden-temelli kiplerde (size/both) tasinir; matris zaten tum kombinasyonlari kapsar.
  const keepSizePrice = mode === null || mode === "size" || mode === "both";
  const variations: ProfilePricing["variations"] = [
    ...profile.sizes.map((s) => ({
      propertyName: profile.sizeName,
      value: s.value,
      priceCents: keepSizePrice && s.priceCents != null && s.priceCents > 0 ? s.priceCents : null,
    })),
    ...colors.map((c) => ({ propertyName: profile.colorName, value: c.value, priceCents: null })),
  ];
  const priceMatrix = buildPriceMatrix(profile, colors);
  return { priceCents: minPriceCents(priceMatrix, profile.price), variations, priceMatrix, priceVaryOn: mode, colorCount: colors.length };
}

/**
 * Profil sablonu + SKU -> taslak ListingInput (dolar).
 *  - Baslik = SKU kodu (profil adi hicbir yerde gecmez; YZ basliklari gelene kadar Toplu Duzenle'de degistirilir).
 *  - Varyasyonlar: Beden x (murekkep tonuna uyan) Renk; her kombinasyonun fiyati priceMatrix'te.
 *  - Kisisellestirme: profil ayari + (SKU'da >1 tasarim varsa) otomatik "Design 1..N" acilir listesi.
 */
export function buildListingInputFromProfile(
  profile: ProfileDTO,
  opts: {
    /** SKU kodu: ilan basligi ve {design} yer tutucusu */
    skuCode: string;
    inkTone: InkTone | string;
    /** SKU'daki tasarim sayisi; > 1 ise kisisellestirmeye tasarim listesi eklenir */
    designCount: number;
    sectionId?: string | null;
    skuId?: string | null;
  },
): ListingInput {
  const skuCode = opts.skuCode.trim();
  const pricing = buildProfilePricing(profile, opts.inkTone);
  const variations: NonNullable<ListingInput["variations"]> = pricing.variations.map((v) => ({
    propertyName: v.propertyName,
    value: v.value,
    price: v.priceCents == null ? null : v.priceCents / 100,
  }));

  return {
    title: truncateAtWord(skuCode, 140),
    description: profile.description.replace(/{design}/gi, () => skuCode),
    price: pricing.priceCents / 100,
    quantity: profile.quantity,
    tags: profile.tags,
    materials: profile.materials,
    styles: profile.styles,
    taxonomyId: profile.taxonomyId,
    whoMade: profile.whoMade,
    whenMade: profile.whenMade,
    isSupply: profile.isSupply,
    isDigital: profile.isDigital,
    productionPartnerIds: profile.productionPartnerIds,
    shippingProfileId: profile.shippingProfileId,
    returnPolicyId: profile.returnPolicyId,
    readinessStateId: profile.readinessStateId,
    itemWeight: profile.itemWeight,
    itemLength: profile.itemLength,
    itemWidth: profile.itemWidth,
    itemHeight: profile.itemHeight,
    itemWeightUnit: profile.itemWeightUnit,
    itemDimensionsUnit: profile.itemDimensionsUnit,
    shouldAutoRenew: profile.shouldAutoRenew,
    isTaxable: profile.isTaxable,
    attributes: profile.attributes,
    personalization: resolveListingQuestions(profile.personalization, opts.designCount),
    priceMatrix: pricing.priceMatrix,
    priceVaryOn: pricing.priceVaryOn,
    state: "draft",
    variations,
    images: [],
    profileId: profile.id,
    sectionId: opts.sectionId ?? null,
    skuId: opts.skuId ?? null,
  };
}
