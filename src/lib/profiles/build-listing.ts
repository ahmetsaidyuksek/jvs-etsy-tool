import type { ListingInput } from "@/lib/listing-types";
import { compatibleColors } from "./colors";
import type { InkTone, ProfileDTO } from "./types";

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

/**
 * Profil + tasarim -> ListingInput (dolar). Varyasyonlar: once bedenler (kendi fiyatlariyla),
 * sonra murekkep tonuna uygun renkler; ilan Etsy'ye gonderilirken beden x renk carpimi olusur.
 */
export function buildListingInputFromProfile(
  profile: ProfileDTO,
  opts: { designName: string; inkTone: InkTone | string; nicheId?: string | null; designId?: string | null },
): ListingInput {
  const designName = opts.designName.trim();
  const colors = compatibleColors(profile.colors, opts.inkTone);

  const variations: NonNullable<ListingInput["variations"]> = [
    ...profile.sizes.map((s) => ({
      propertyName: profile.sizeName,
      value: s.value,
      price: s.priceCents != null && s.priceCents > 0 ? s.priceCents / 100 : null,
    })),
    ...colors.map((c) => ({ propertyName: profile.colorName, value: c.value, price: null })),
  ];

  return {
    title: truncateAtWord(`${designName} ${profile.titleSuffix}`.trim(), 140),
    description: profile.description.replace(/\{design\}/gi, () => designName),
    price: profile.price / 100,
    quantity: profile.quantity,
    tags: [],
    materials: profile.materials,
    taxonomyId: profile.taxonomyId,
    whoMade: profile.whoMade,
    whenMade: profile.whenMade,
    isDigital: profile.isDigital,
    productionPartnerIds: profile.productionPartnerIds,
    shippingProfileId: profile.shippingProfileId,
    returnPolicyId: profile.returnPolicyId,
    readinessStateId: profile.readinessStateId,
    state: "draft",
    variations,
    images: [],
    profileId: profile.id,
    nicheId: opts.nicheId ?? null,
    designId: opts.designId ?? null,
  };
}
