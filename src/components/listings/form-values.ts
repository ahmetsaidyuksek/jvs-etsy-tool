// Ilan formunun durumu ve donusumleri. Client ve server tarafinda kullanilir (saf fonksiyonlar).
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

  const price = parseNumber(v.price);
  if (price === undefined) errors.price = "Fiyat gerekli";
  const quantity = parseNumber(v.quantity);
  if (quantity === undefined) errors.quantity = "Adet gerekli";
  else if (!Number.isInteger(quantity) || quantity < 0 || quantity > 999) {
    errors.quantity = "Adet 0 ile 999 arasında tam sayı olmalı";
  }

  v.variations.forEach((r, i) => {
    if (!r.propertyName.trim() || !r.value.trim()) {
      errors.variations ??= "Her varyasyon satırında özellik adı ve değer olmalı";
    }
    if (r.price.trim() !== "" && !((parseNumber(r.price) ?? 0) > 0)) {
      errors.variations ??= `Varyasyon ${i + 1}: fiyat sıfırdan büyük bir sayı olmalı`;
    }
    if (r.quantity.trim() !== "" && parseNumber(r.quantity) === undefined) {
      errors.variations ??= `Varyasyon ${i + 1}: stok geçerli bir sayı olmalı`;
    }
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
