/**
 * Profil duzenleyicisi: 4 adim (Urun / Varyasyon ve fiyat / Etsy ayarlari / Mockup ve medya).
 * Dogrulama hata anahtarlarini adimlara esler (rozet sayisi + ilk hatali adim) ve URL hash'lerini (eski sekme kimlikleri dahil) adimlara cozer.
 */

export const PROFILE_STEPS = ["urun", "varyasyon", "etsy", "medya"] as const;
export type ProfileStepId = (typeof PROFILE_STEPS)[number];

const FIELD_STEP: Record<string, ProfileStepId> = {
  name: "urun",
  description: "urun",
  quantity: "urun",
  notes: "urun",
  isActive: "urun",
  tags: "urun",
  styles: "urun",
  price: "varyasyon",
  baseCost: "varyasyon",
  buyerShipping: "varyasyon",
  variations: "varyasyon",
  personalization: "etsy",
  taxonomyId: "etsy",
  attributes: "etsy",
  shippingProfileId: "etsy",
  returnPolicyId: "etsy",
  readinessStateId: "etsy",
  productionPartnerIds: "etsy",
  whoMade: "etsy",
  whenMade: "etsy",
  isDigital: "etsy",
  isSupply: "etsy",
  shouldAutoRenew: "etsy",
  isTaxable: "etsy",
  materials: "etsy",
  itemWeight: "etsy",
  itemWeightUnit: "etsy",
  itemLength: "etsy",
  itemWidth: "etsy",
  itemHeight: "etsy",
  itemDimensionsUnit: "etsy",
};

/** "Gelismis" acilir bolumundeki alanlar (hatasi varsa bolum acik gelir). */
export const ADVANCED_FIELDS: readonly string[] = [
  "productionPartnerIds",
  "isSupply",
  "itemWeight",
  "itemWeightUnit",
  "itemLength",
  "itemWidth",
  "itemHeight",
  "itemDimensionsUnit",
  "shouldAutoRenew",
  "isTaxable",
];

/** Tanimsiz alanlar ilk adima (Urun) duser; hicbir hata gorunmez kalmaz. */
export function stepForErrorKey(key: string): ProfileStepId {
  const top = key.split(".")[0] ?? "";
  return FIELD_STEP[top] ?? "urun";
}

/** Hata kayitlarindaki ust duzey anahtarlari (noktasiz) adim basina sayar. */
export function errorCountsByStep(errors: Readonly<Record<string, string>>): Partial<Record<ProfileStepId, number>> {
  const out: Partial<Record<ProfileStepId, number>> = {};
  for (const key of Object.keys(errors)) {
    if (key.includes(".")) continue;
    const step = stepForErrorKey(key);
    out[step] = (out[step] ?? 0) + 1;
  }
  return out;
}

export function hasAdvancedError(errors: Readonly<Record<string, string>>): boolean {
  return ADVANCED_FIELDS.some((f) => errors[f] != null);
}

export function firstErrorStep(counts: Partial<Record<ProfileStepId, number>>): ProfileStepId | null {
  return PROFILE_STEPS.find((s) => (counts[s] ?? 0) > 0) ?? null;
}

/** Bir hash'in cozumu: adim + (varsa) kaydirilacak eleman kimligi; ozel paneller (bagli ilanlar / hazirlik). */
export type HashTarget = { step: ProfileStepId; anchor?: string } | { panel: "linked" | "readiness" };

const HASH_ALIASES: Record<string, HashTarget> = {
  // yeni adimlar
  urun: { step: "urun" },
  varyasyon: { step: "varyasyon" },
  etsy: { step: "etsy" },
  medya: { step: "medya" },
  // eski sekme kimlikleri
  genel: { step: "urun" },
  "ek-alanlar": { step: "urun", anchor: "ek-alanlar" },
  varyasyonlar: { step: "varyasyon" },
  fiyat: { step: "varyasyon", anchor: "fiyat" },
  bedenler: { step: "varyasyon" },
  "etsy-ayarlari": { step: "etsy" },
  kategori: { step: "etsy", anchor: "kategori" },
  "kategori-ozellikleri": { step: "etsy", anchor: "ozellikler" },
  ozellikler: { step: "etsy", anchor: "ozellikler" },
  kisisellestirme: { step: "etsy", anchor: "kisisellestirme" },
  gorseller: { step: "medya", anchor: "gorseller" },
  "bos-mockup": { step: "medya", anchor: "bos-mockup-eslestirme" },
  "bos-mockup-eslestirme": { step: "medya", anchor: "bos-mockup-eslestirme" },
  hazirlik: { panel: "readiness" },
  "bagli-ilanlar": { panel: "linked" },
};

export function resolveStepHash(hash: string): HashTarget | null {
  let id = hash.startsWith("#") ? hash.slice(1) : hash;
  try {
    id = decodeURIComponent(id);
  } catch {
    // bozuk kodlama oldugu gibi kalir
  }
  if (!id) return null;
  return HASH_ALIASES[id] ?? null;
}

/** Hazirlik maddesinin (readiness key) atlayacagi adim ve alan. */
export function readinessTarget(key: string): { step: ProfileStepId; anchor?: string } {
  if (key.startsWith("mockup-")) return { step: "medya", anchor: "bos-mockup-eslestirme" };
  switch (key) {
    case "description":
      return { step: "urun", anchor: "description" };
    case "tags":
      return { step: "urun", anchor: "tags" };
    case "variations":
    case "sizes":
    case "colors":
    case "limit":
      return { step: "varyasyon", anchor: "varyasyonlar" };
    case "prices":
      return { step: "varyasyon", anchor: "fiyat" };
    case "taxonomy":
      return { step: "etsy", anchor: "kategori" };
    case "attributes":
      return { step: "etsy", anchor: "ozellikler" };
    case "personalization":
      return { step: "etsy", anchor: "kisisellestirme" };
    case "shipping":
      return { step: "etsy", anchor: "shipping" };
    case "returns":
      return { step: "etsy", anchor: "return" };
    case "processing":
      return { step: "etsy", anchor: "readiness" };
    case "mockups":
    case "print-areas":
      return { step: "medya", anchor: "bos-mockup-eslestirme" };
    case "image-total":
    case "video":
      return { step: "medya", anchor: "gorseller" };
    default:
      return { step: "urun" };
  }
}
