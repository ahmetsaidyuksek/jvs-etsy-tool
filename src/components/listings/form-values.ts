// Ilan formunun durumu ve donusumleri. Client ve server tarafinda kullanilir (saf fonksiyonlar).
import {
  validatePriceUsd,
  validateQuantity,
  validateTitle,
} from "@/lib/etsy/limits";
import {
  listingInputSchema,
  fromCents,
  normalizePriceMatrix,
  type ListingDTO,
  type ListingInput,
  type ListingState,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";

import { validateTitleTemplate } from "@/lib/templates/listing-template";
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";
import { initialVarState, varStateForSave, varStateProblem, type ListingVarState } from "./listing-variation-state";

export type ImageRow = { key: string; url: string; altText: string };

export type ListingFormValues = {
  title: string;
  description: string;
  price: string;
  quantity: string;
  sku: string;
  state: ListingState;
  tags: string[];
  materials: string[];
  taxonomyId: number | null;
  whoMade: WhoMade;
  whenMade: WhenMade;
  isDigital: boolean;
  isSupply: boolean;
  /** null: Ayarlardaki varsayilan kullanilir */
  shippingProfileId: string | null;
  returnPolicyId: string | null;
  productionPartnerIds: string[];
  /** Genel varyasyon durumu (1-3 varyasyon, fiyat kipi, kombinasyonlar, deger basina adet/SKU) */
  varState: ListingVarState;
  images: ImageRow[];
};

/** Ayarlardan okunan varsayilanlarin adlari (ipucu metni icin). */
export type DefaultHints = {
  shipping: string | null;
  returnPolicy: string | null;
  taxonomy: string | null;
  partners: string[];
};

export type FormErrors = Record<string, string>;

let keySeq = 0;
/** Liste satirlari icin benzersiz anahtar. */
export function newKey(): string {
  keySeq += 1;
  return `${Date.now().toString(36)}-${keySeq}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Mevcut ilani forma cevirir (fiyatlar sent -> dolar). */
export function formValuesFromListing(l: ListingDTO): ListingFormValues {
  return {
    title: l.title,
    description: l.description,
    price: fromCents(l.price).toFixed(2),
    quantity: String(l.quantity),
    sku: l.sku ?? "",
    state: l.state,
    tags: l.tags,
    materials: l.materials,
    taxonomyId: l.taxonomyId,
    whoMade: l.whoMade,
    whenMade: l.whenMade,
    isDigital: l.isDigital,
    isSupply: l.isSupply,
    shippingProfileId: l.shippingProfileId,
    returnPolicyId: l.returnPolicyId,
    productionPartnerIds: l.productionPartnerIds,
    varState: initialVarState(l),
    images: l.images.map((img) => ({ key: newKey(), url: img.url, altText: img.altText ?? "" })),
  };
}

/** "12,5" ve "12.5" kabul eder. Bos veya gecersizse undefined. */
export function parseNumber(s: string): number | undefined {
  const t = s.trim().replace(",", ".");
  if (t === "") return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** Ilan fiyati (sent) ya da gecersizse null. */
export function basePriceCentsOf(v: Pick<ListingFormValues, "price">): number | null {
  const p = parseNumber(v.price);
  return p === undefined ? null : Math.round(p * 100);
}

/** Form metinlerini API girdisine (dolar, sayi) cevirir. Dogrulama yapmaz. */
export function buildListingInput(v: ListingFormValues): ListingInput {
  // Varyasyonlar: dokunulmadiysa yuklenen satirlar aynen, matris/kip gonderilmez (sunucudaki saklanan kalir);
  // dokunulduysa genel modelden uretilen satirlar + tam matris + kip.
  const save = varStateForSave(v.varState, basePriceCentsOf(v));
  const pricingPart = save.pricing ? { priceVaryOn: save.pricing.priceVaryOn, priceMatrix: normalizePriceMatrix(save.pricing.priceMatrix) } : {};
  return {
    ...pricingPart,
    title: v.title.trim(),
    description: v.description.trim(),
    price: parseNumber(v.price) ?? 0,
    quantity: parseNumber(v.quantity) ?? 0,
    sku: v.sku.trim() || null,
    state: v.state,
    tags: v.tags,
    materials: v.materials,
    taxonomyId: v.taxonomyId,
    whoMade: v.whoMade,
    whenMade: v.whenMade,
    isSupply: v.isSupply,
    isDigital: v.isDigital,
    shippingProfileId: v.shippingProfileId,
    returnPolicyId: v.returnPolicyId,
    productionPartnerIds: v.productionPartnerIds,
    variations: save.rows.map((r) => ({
      propertyName: r.propertyName.trim(),
      value: r.value.trim(),
      price: r.price == null ? null : r.price / 100,
      quantity: r.quantity,
      sku: r.sku,
      isEnabled: r.isEnabled,
    })),
    images: v.images.map((img) => ({ url: img.url.trim(), altText: img.altText.trim() || null })),
  };
}

/**
 * Formu dogrular. Hata varsa input null olur; errors ust duzey alan adina gore Turkce mesajlar icerir.
 */
export function validateForm(v: ListingFormValues, t: TFunction = DEFAULT_T): { input: ListingInput | null; errors: FormErrors; messages: string[] } {
  const errors: FormErrors = {};

  const titleError = validateTitleTemplate(v.title, t) ?? validateTitle(v.title, t);
  if (titleError) errors.title = titleError;
  const price = parseNumber(v.price);
  if (price === undefined) errors.price = t("lf.form.requiredPrice");
  else {
    const e = validatePriceUsd(price, undefined, t);
    if (e) errors.price = e;
  }
  const quantity = parseNumber(v.quantity);
  if (quantity === undefined) errors.quantity = t("lf.form.requiredQuantity");
  else {
    const e = validateQuantity(quantity, undefined, t);
    if (e) errors.quantity = e;
  }

  const varProblem = varStateProblem(v.varState);
  if (varProblem) errors.variations = varProblem;

  const input = buildListingInput(v);
  const parsed = listingInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (key === "priceMatrix") {
        errors.pricing ??= issue.message;
        continue;
      }
      errors[key] ??= issue.message;
    }
  }

  const messages = [...new Set(Object.values(errors))];
  return { input: messages.length === 0 ? input : null, errors, messages };
}
