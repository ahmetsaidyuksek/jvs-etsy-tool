// Ilan formunun durumu ve donusumleri. Client ve server tarafinda kullanilir (saf fonksiyonlar).
import {
  SKU_MAX,
  charCount,
  validatePriceUsd,
  validateQuantity,
  validateTitle,
  validateVariationValue,
} from "@/lib/etsy/limits";
import {
  listingInputSchema,
  fromCents,
  type ListingDTO,
  type ListingInput,
  type ListingState,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";

export type VariationRow = {
  key: string;
  propertyName: string;
  value: string;
  /** Dolar; bos ise ilan fiyati kullanilir */
  price: string;
  /** Bos ise ilan adedi kullanilir */
  quantity: string;
  sku: string;
  isEnabled: boolean;
};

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
  variations: VariationRow[];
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

export function emptyVariationRow(): VariationRow {
  return { key: newKey(), propertyName: "", value: "", price: "", quantity: "", sku: "", isEnabled: true };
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
    variations: l.variations.map((v) => ({
      key: newKey(),
      propertyName: v.propertyName,
      value: v.value,
      price: v.price == null ? "" : fromCents(v.price).toFixed(2),
      quantity: v.quantity == null ? "" : String(v.quantity),
      sku: v.sku ?? "",
      isEnabled: v.isEnabled,
    })),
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

/** Satir bazli Etsy kurali hatalari (mevcut kayitlar dahil; gecersiz alan kirmizi gosterilir). */
export function variationRowErrors(r: VariationRow): Partial<Record<"propertyName" | "value" | "price" | "quantity" | "sku", string>> {
  const e: Partial<Record<"propertyName" | "value" | "price" | "quantity" | "sku", string>> = {};
  const pn = validateVariationValue(r.propertyName, "Özellik adı");
  if (pn) e.propertyName = pn;
  const v = validateVariationValue(r.value, "Değer");
  if (v) e.value = v;
  if (r.price.trim() !== "") {
    const p = validatePriceUsd(parseNumber(r.price) ?? null, "Fiyat");
    if (p) e.price = p;
  }
  if (r.quantity.trim() !== "") {
    const q = validateQuantity(parseNumber(r.quantity) ?? null, "Stok");
    if (q) e.quantity = q;
  }
  if (charCount(r.sku.trim()) > SKU_MAX) e.sku = `SKU en fazla ${SKU_MAX} karakter olabilir`;
  return e;
}

/** Form metinlerini API girdisine (dolar, sayi) cevirir. Dogrulama yapmaz. */
export function buildListingInput(v: ListingFormValues): ListingInput {
  return {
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
    variations: v.variations.map((r) => ({
      propertyName: r.propertyName.trim(),
      value: r.value.trim(),
      price: r.price.trim() === "" ? null : (parseNumber(r.price) ?? null),
      quantity: r.quantity.trim() === "" ? null : (parseNumber(r.quantity) ?? null),
      sku: r.sku.trim() || null,
      isEnabled: r.isEnabled,
    })),
    images: v.images.map((img) => ({ url: img.url.trim(), altText: img.altText.trim() || null })),
  };
}

/**
 * Formu dogrular. Hata varsa input null olur; errors ust duzey alan adina gore Turkce mesajlar icerir.
 */
export function validateForm(v: ListingFormValues): { input: ListingInput | null; errors: FormErrors; messages: string[] } {
  const errors: FormErrors = {};

  const titleError = validateTitle(v.title);
  if (titleError) errors.title = titleError;
  const price = parseNumber(v.price);
  if (price === undefined) errors.price = "Fiyat gerekli";
  else {
    const e = validatePriceUsd(price, "Fiyat");
    if (e) errors.price = e;
  }
  const quantity = parseNumber(v.quantity);
  if (quantity === undefined) errors.quantity = "Adet gerekli";
  else {
    const e = validateQuantity(quantity);
    if (e) errors.quantity = e;
  }

  v.variations.forEach((r, i) => {
    const rowErrors = Object.values(variationRowErrors(r));
    if (rowErrors.length > 0) errors.variations ??= `Varyasyon ${i + 1}: ${rowErrors[0]}`;
  });

  const input = buildListingInput(v);
  const parsed = listingInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      errors[key] ??= issue.message;
    }
  }

  const messages = [...new Set(Object.values(errors))];
  return { input: messages.length === 0 ? input : null, errors, messages };
}
