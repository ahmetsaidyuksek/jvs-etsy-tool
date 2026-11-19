import type { ListingInput, PriceMatrixEntry } from "@/lib/listing-types";
import { resolveListingQuestions } from "@/lib/personalization";
import { priceModeToVaryOn } from "@/lib/variations/alias";
import { listCells } from "@/lib/variations/combos";
import { filterByInkTone } from "@/lib/variations/ink";
import { legacyToModel } from "@/lib/variations/legacy";
import { priceModeIndex } from "@/lib/variations/model";
import type { VariationModel } from "@/lib/variations/types";
import { minPriceCents } from "./matrix";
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

/** Profilin fiyat/varyasyon tarafi: ilan fiyati, (murekkep tonuna uyan) varyasyonlar ve fiyat matrisi (sent). */
export type ProfilePricing = {
  priceCents: number;
  variations: { propertyName: string; value: string; priceCents: number | null }[];
  priceMatrix: PriceMatrixEntry[];
  /** Profil kipi (null = eski davranis); ilana aynen kopyalanir (eski adlarla; ilan duzeyinde konuma gore: size = 1. varyasyon) */
  priceVaryOn: PriceVaryOn | null;
  /** Murekkep tonuna uyan renk sayisi (renk varyasyonu yoksa 0) */
  colorCount: number;
  /** Renk varyasyonu var ama murekkebe uyan renk kalmadi */
  noCompatibleColor: boolean;
};

export type PricingProfile = Pick<ProfileDTO, "price" | "sizeName" | "sizes" | "colorName" | "colors" | "cellOverrides" | "baseCostCents"> &
  Partial<Pick<ProfileDTO, "priceVaryOn" | "sizeGroupPrices">> & {
    /** Genel model (gercek kaynak); verilirse eski beden/renk alanlari yok sayilir. */
    variationModel?: VariationModel;
  };

/** Profilin genel modeli (yoksa eski alanlardan). */
export function profileModel(profile: PricingProfile): VariationModel {
  if (profile.variationModel) return profile.variationModel;
  return legacyToModel({
    sizeName: profile.sizeName,
    sizes: profile.sizes,
    colorName: profile.colorName,
    colors: profile.colors,
    cellOverrides: profile.cellOverrides,
    priceVaryOn: profile.priceVaryOn ?? null,
    sizeGroupPrices: profile.sizeGroupPrices ?? [],
  });
}

export function buildProfilePricing(profile: PricingProfile, inkTone: InkTone | string): ProfilePricing {
  const { model, colorCount, noCompatibleColor } = filterByInkTone(profileModel(profile), inkTone);
  const base = { priceCents: profile.price, costCents: profile.baseCostCents };
  const mode = model.priceMode;
  const modeIdx = priceModeIndex(mode);
  // Degerin kendi fiyati yalnizca renk olmayan varyasyonlarda ve o varyasyon fiyati belirliyorsa (eski kip, all, variation:i) tasinir;
  // matris zaten tum kombinasyonlari kapsar.
  const variations: ProfilePricing["variations"] = model.variations.flatMap((v, i) =>
    v.values.map((x) => ({
      propertyName: v.name,
      value: x.value,
      priceCents:
        !v.isColor && (mode === null || mode === "all" || modeIdx === i) && x.priceCents != null && x.priceCents > 0 ? x.priceCents : null,
    })),
  );
  const priceMatrix: PriceMatrixEntry[] =
    model.variations.length === 0
      ? []
      : listCells(model, base).map((c) => ({ keys: c.keys, priceCents: c.priceCents, ...(c.enabled ? {} : { enabled: false }) }));
  return {
    priceCents: minPriceCents(priceMatrix, profile.price),
    variations,
    priceMatrix,
    priceVaryOn: priceModeToVaryOn(mode) as PriceVaryOn | null,
    colorCount,
    noCompatibleColor,
  };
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
    /** SKU kodu: ilan basligi (sablon kodlari {sku} vb. Etsy'ye gonderirken cozulur) */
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
    description: profile.description,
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
