// Etsy gonderim yuklerinin ve dogrulamanin SAF cekirdegi (I/O yok; testlenebilir).
import {
  IMAGES_MAX,
  QUESTIONS_MAX,
  validateAltText,
  validateAttributeValue,
  validateDescription,
  validateMaterials,
  validatePriceCents,
  validateProductCount,
  validateQuantity,
  validateSku,
  validateStyles,
  validateTags,
  validateTitle,
  validateVariationValue,
} from "@/lib/etsy/limits";
import type { CreateDraftListingInput, UpdateInventoryInput, UpdateListingInput } from "@/lib/etsy/types";
import { fromCents, type ListingDTO } from "@/lib/listing-types";
import {
  DESIGN_QUESTION_TEXT,
  questionIssues,
  toEtsyQuestions,
  type PersonalizationQuestion,
} from "@/lib/personalization";
import type { ListingDefaults } from "@/lib/settings";
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";
import { resolveListingTexts, unknownCodeWarningT, type TemplateExtra } from "@/lib/templates/listing-template";
import { CUSTOM_PROPERTY_IDS, buildInventory, inventoryProductCap, minOfferingPrice } from "./inventory";
import { SyncError } from "./errors";

export function toEtsyId(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/** Hem resolveListing hem "Yayina hazirlik" kontrolu ayni metinleri kullanir (tekrarlar elenir). */
export const RESOLVE_MESSAGES = {
  descriptionEmpty: "Açıklama boş olamaz.",
  taxonomy: "Kategori (taxonomy) seçilmemiş. Ayarlar sayfasından varsayılan bir kategori seçin.",
  shipping: "Kargo profili seçilmemiş. Ayarlar sayfasından varsayılan bir kargo profili seçin.",
  returns: "İade politikası seçilmemiş. Ayarlar sayfasından varsayılan bir iade politikası seçin.",
  readinessState: "Hazırlık süresi (processing profile) seçilmemiş. Ayarlar sayfasından birini seçin.",
  noEnabledProduct: "En az bir ürün seçeneği etkin olmalı.",
} as const;

export type PayloadContext = {
  defaults: ListingDefaults;
  /** Etsy bolum kimligi (varsa) */
  etsySectionId?: number | string;
  /** Sablon kodlari icin SKU/bolum bilgisi ({sku}, {section}, {designs}); verilmezse l.sku kullanilir */
  template?: TemplateExtra;
  /** Uyari metinlerinin dili (verilmezse Turkce) */
  t?: TFunction;
};

export type ResolvedListing = {
  readinessStateId: number | null;
  create: CreateDraftListingInput | null;
  update: UpdateListingInput;
  inventory: UpdateInventoryInput | null;
  errors: string[];
  /** Engellemeyen uyarilar (ornegin bilinmeyen sablon kodu) */
  warnings: string[];
  /** Sablon kodlari cozulmus, Etsy'ye gidecek baslik ve aciklama */
  title: string;
  description: string;
};

/** Ilanin Etsy'ye gidecek tum yuklerini ve engelleyici hatalari hesaplar. */
export function resolveListing(l: ListingDTO, ctx: PayloadContext): ResolvedListing {
  const d = ctx.defaults;
  const errors: string[] = [];
  const add = (e: string | null) => {
    if (e) errors.push(e);
  };

  if (l.origin === "imported") errors.push("Bu ilan mağazadan içe aktarıldı; Etsy'ye gönderilemez.");
  const warnings: string[] = [];
  // Sablon kodlari canli cozulur: Etsy'ye giden metin ve sinirlar COZULMUS metin uzerinden dogrulanir.
  const texts = resolveListingTexts(l, { ...ctx.template, skuCode: ctx.template?.skuCode ?? l.sku });
  add(texts.titleError);
  add(validateTitle(texts.title));
  if (!l.description.trim()) errors.push(RESOLVE_MESSAGES.descriptionEmpty);
  else add(validateDescription(texts.description));
  const T = ctx.t ?? DEFAULT_T;
  for (const c of texts.unknown) warnings.push(unknownCodeWarningT(T)(c));
  for (const c of texts.empty) warnings.push(T("lf.form.codeEmpty", { code: c }));
  add(validatePriceCents(l.price));
  add(validateQuantity(l.quantity));
  if (l.sku) add(validateSku(l.sku));
  add(validateTags(l.tags));
  add(validateMaterials(l.materials));
  add(validateStyles(l.styles));
  for (const a of l.attributes) for (const v of a.values) add(validateAttributeValue(v));
  for (const a of l.attributes) for (const v of a.values) if (v.includes(",")) errors.push(`Kategori özelliği değerinde virgül olamaz: "${v}"`);

  const taxonomyId = l.taxonomyId ?? d.taxonomyId;
  if (!taxonomyId) errors.push(RESOLVE_MESSAGES.taxonomy);

  let shipping: number | undefined;
  let returnPolicy: number | undefined;
  let readiness: number | undefined;
  if (!l.isDigital) {
    shipping = toEtsyId(l.shippingProfileId ?? d.shippingProfileId);
    returnPolicy = toEtsyId(l.returnPolicyId ?? d.returnPolicyId);
    readiness = toEtsyId(l.readinessStateId ?? d.readinessStateId);
    if (!shipping) errors.push(RESOLVE_MESSAGES.shipping);
    if (!returnPolicy) errors.push(RESOLVE_MESSAGES.returns);
    if (!readiness) errors.push(RESOLVE_MESSAGES.readinessState);
  }

  // Varyasyon kurallari
  const names = new Set(l.variations.map((v) => v.propertyName));
  if (names.size > CUSTOM_PROPERTY_IDS.length) errors.push(`Etsy en fazla ${CUSTOM_PROPERTY_IDS.length} varyasyon özelliğini (ör. Beden, Renk, Stil) destekler.`);
  for (const n of names) add(validateVariationValue(n, "Varyasyon adı"));
  for (const v of l.variations) add(validateVariationValue(v.value));
  for (const v of l.variations) if (v.price != null) add(validatePriceCents(v.price, "Varyasyon fiyatı"));

  let inventory: ReturnType<typeof buildInventory> | null = null;
  if (names.size <= CUSTOM_PROPERTY_IDS.length) {
    try {
      inventory = buildInventory(l, readiness ?? null);
    } catch (err) {
      if (!(err instanceof SyncError)) throw err;
      errors.push(err.message);
    }
  }
  if (inventory) {
    add(validateProductCount(inventory.products.length, inventoryProductCap(inventory)));
    if (!inventory.products.some((p) => p.offerings.some((o) => o.is_enabled))) errors.push(RESOLVE_MESSAGES.noEnabledProduct);
    for (const p of inventory.products) {
      for (const o of p.offerings) {
        add(validatePriceCents(Math.round(o.price * 100), "Ürün fiyatı"));
        add(validateQuantity(o.quantity, "Ürün adedi"));
      }
    }
  }

  // Gorsel / video / kisisellestirme / bolum
  if (l.images.length > IMAGES_MAX) errors.push(`Etsy ilan başına en fazla ${IMAGES_MAX} görsele izin verir (şu an ${l.images.length}).`);
  for (const img of l.images) {
    if (img.altText) add(validateAltText(img.altText));
    if (!img.driveFileId && !/^https?:\/\//i.test(img.url)) errors.push(`Görsel ${img.rank}: Drive dosyası ya da http(s) adresi yok.`);
  }
  if (l.personalization.length > QUESTIONS_MAX) errors.push(`En fazla ${QUESTIONS_MAX} kişiselleştirme sorusu olabilir.`);
  for (const q of l.personalization) errors.push(...questionIssues(q));

  let create: CreateDraftListingInput | null = null;
  if (taxonomyId) {
    const shopSection = toEtsyId(ctx.etsySectionId == null ? null : String(ctx.etsySectionId));
    create = {
      quantity: l.quantity,
      title: texts.title,
      description: texts.description,
      price: inventory ? minOfferingPrice(inventory) : fromCents(l.price),
      who_made: l.whoMade ?? d.whoMade,
      when_made: l.whenMade ?? d.whenMade,
      taxonomy_id: taxonomyId,
      is_supply: l.isSupply,
      type: l.isDigital ? "download" : "physical",
    };
    if (shipping) create.shipping_profile_id = shipping;
    if (returnPolicy) create.return_policy_id = returnPolicy;
    if (readiness) create.readiness_state_id = readiness;
    if (shopSection) create.shop_section_id = shopSection;
    if (l.materials.length) create.materials = l.materials;
    if (l.tags.length) create.tags = l.tags;
    if (l.styles.length) create.styles = l.styles;
    const partners = (l.productionPartnerIds.length ? l.productionPartnerIds : d.productionPartnerIds)
      .map(toEtsyId)
      .filter((n): n is number => n !== undefined);
    if (partners.length) create.production_partner_ids = partners;
    if (l.itemWeight != null && l.itemWeightUnit) {
      create.item_weight = l.itemWeight;
      create.item_weight_unit = l.itemWeightUnit;
    }
    if (l.itemDimensionsUnit && (l.itemLength != null || l.itemWidth != null || l.itemHeight != null)) {
      if (l.itemLength != null) create.item_length = l.itemLength;
      if (l.itemWidth != null) create.item_width = l.itemWidth;
      if (l.itemHeight != null) create.item_height = l.itemHeight;
      create.item_dimensions_unit = l.itemDimensionsUnit;
    }
    if (l.shouldAutoRenew != null) create.should_auto_renew = l.shouldAutoRenew;
    if (l.isTaxable != null) create.is_taxable = l.isTaxable;
  }

  return { readinessStateId: readiness ?? null, create, update: create ? toUpdateInput(create) : {}, inventory, errors, warnings, title: texts.title, description: texts.description };
}

/**
 * Olusturma yukunden guncelleme yukunu turetir: yalnizca updateListing semasinin izin verdigi alanlar
 * (price/quantity/sku/styles/readiness_state_id/type YOK; onlar envanter ya da olusturma ile gider).
 */
export function toUpdateInput(c: CreateDraftListingInput): UpdateListingInput {
  const u: UpdateListingInput = {
    title: c.title,
    description: c.description,
    who_made: c.who_made,
    when_made: c.when_made,
    taxonomy_id: c.taxonomy_id,
    is_supply: c.is_supply,
  };
  const keys = [
    "materials",
    "tags",
    "shipping_profile_id",
    "return_policy_id",
    "shop_section_id",
    "production_partner_ids",
    "item_weight",
    "item_length",
    "item_width",
    "item_height",
    "item_weight_unit",
    "item_dimensions_unit",
    "should_auto_renew",
    "is_taxable",
  ] as const;
  for (const k of keys) {
    if (c[k] !== undefined) (u as Record<string, unknown>)[k] = c[k];
  }
  return u;
}

// --- Kisisellestirme ------------------------------------------------------------------

export type FallbackPersonalization = {
  body: ReturnType<typeof toEtsyQuestions>;
  /** Etsy'ye gonderilmeyen (atilan) sorularin metinleri */
  dropped: string[];
};

// Alici (ABD) bu metni gorur: ilan dili Ingilizce.
export const FALLBACK_QUESTION_TEXT = "Design number";

/**
 * Coklu soru/acilir liste reddedilirse tek zorunlu metin sorusu:
 * tasarim listesi varsa "Design number" (en fazla 2 karakter); yoksa ilk metin kutusu. Digerleri atilir ve bildirilir.
 * Ana metin kutusuyla birlestirmek mumkun degildir (Etsy tek metin sorusu kabul eder): tasarim sorusu korunur.
 */
export function buildFallbackPersonalization(questions: PersonalizationQuestion[]): FallbackPersonalization | null {
  const design = questions.find((q) => q.type === "dropdown" && q.text === DESIGN_QUESTION_TEXT);
  if (design) {
    const n = design.options.length;
    return {
      body: [
        {
          question_text: FALLBACK_QUESTION_TEXT,
          instructions: `Enter the design number (1-${n})`,
          question_type: "text_input",
          required: true,
          max_allowed_characters: 2,
        },
      ],
      dropped: questions.filter((q) => q !== design).map((q) => q.text),
    };
  }
  const text = questions.find((q) => q.type === "text_input");
  if (!text) return null;
  return { body: toEtsyQuestions([text]), dropped: questions.filter((q) => q !== text).map((q) => q.text) };
}
