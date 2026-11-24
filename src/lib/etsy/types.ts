// Etsy Open API v3 yanit tipleri (yalnizca kullanilan alanlar).
// Not: Etsy tum alan adlarini snake_case dondurur.

export type EtsyListingState = "active" | "inactive" | "draft" | "expired" | "sold_out";

export type EtsyUser = {
  user_id: number;
  shop_id?: number;
  primary_email?: string | null;
};

export type EtsyShop = {
  shop_id: number;
  user_id: number;
  shop_name: string;
  title?: string | null;
  currency_code?: string;
  listing_active_count?: number;
  num_favorers?: number;
  /** Mağaza yorum sayısı / ortalaması (yorum yoksa null) */
  review_count?: number | null;
  review_average?: number | null;
  transaction_sold_count?: number;
  url?: string;
};

/**
 * Etsy magaza bolumu (GET /shops/{shop_id}/sections).
 * TODO(verify): alan adlari Etsy dokumanindan (ShopSection) hatirlanarak yazildi; canli yanitla dogrulanmadi.
 */
export type EtsyShopSection = {
  shop_section_id: number;
  title: string;
  rank?: number;
  user_id?: number;
  active_listing_count?: number;
};

export type EtsyListingImage = {
  listing_id: number;
  listing_image_id: number;
  rank: number;
  url_75x75?: string;
  url_170x135?: string;
  url_570xN: string;
  url_fullxfull: string;
  alt_text?: string | null;
};

export type EtsyPrice = {
  /** Kucuk birim cinsinden (sent) */
  amount: number;
  divisor: number;
  currency_code: string;
};

export type EtsyShopListing = {
  listing_id: number;
  user_id: number;
  shop_id: number;
  title: string;
  description: string;
  state: EtsyListingState;
  quantity: number;
  price: EtsyPrice;
  url?: string;
  views: number;
  num_favorers: number;
  tags: string[];
  materials: string[];
  taxonomy_id: number | null;
  who_made: string;
  when_made: string;
  is_supply: boolean;
  shipping_profile_id: number | null;
  return_policy_id?: number | null;
  readiness_state_id?: number | null;
  production_partner_ids?: number[];
  type?: "physical" | "download" | "both";
  has_variations?: boolean;
  skus?: string[];
  images?: EtsyListingImage[];
  created_timestamp: number;
  last_modified_timestamp: number;
};

export type EtsyListingsPage = { count: number; results: EtsyShopListing[] };

export type EtsyPropertyValue = {
  property_id: number;
  property_name: string;
  scale_id?: number | null;
  value_ids: number[];
  values: string[];
};

export type EtsyOffering = {
  offering_id?: number;
  /** Okurken EtsyPrice nesnesi, yazarken ondalik dolar sayisi */
  price: EtsyPrice | number;
  quantity: number;
  is_enabled: boolean;
};

export type EtsyInventoryProduct = {
  product_id?: number;
  sku: string;
  is_deleted?: boolean;
  offerings: EtsyOffering[];
  property_values: EtsyPropertyValue[];
};

export type EtsyListingInventory = {
  products: EtsyInventoryProduct[];
  price_on_property?: number[];
  quantity_on_property?: number[];
  sku_on_property?: number[];
};

export type EtsyShippingProfile = {
  shipping_profile_id: number;
  title: string;
  origin_country_iso?: string;
  min_processing_days?: number | null;
  max_processing_days?: number | null;
};

export type EtsyReturnPolicy = {
  return_policy_id: number;
  accepts_returns: boolean;
  accepts_exchanges: boolean;
  return_deadline: number | null;
};

/** "Processing profile" / readiness state definition */
export type EtsyReadinessStateDefinition = {
  readiness_state_id: number;
  readiness_state: "ready_to_ship" | "made_to_order" | string;
  min_processing_time: number;
  max_processing_time: number;
  processing_time_unit: "days" | "weeks" | string;
};

export type EtsyProductionPartner = {
  production_partner_id: number;
  partner_name: string;
  location?: string;
};

export type EtsySellerTaxonomyNode = {
  id: number;
  level: number;
  name: string;
  parent_id: number | null;
  children: EtsySellerTaxonomyNode[];
  full_path_taxonomy_ids?: number[];
};

export type EtsyTransaction = {
  transaction_id: number;
  title: string;
  listing_id: number;
  quantity: number;
  price: EtsyPrice;
  shipping_cost?: EtsyPrice;
  created_timestamp?: number;
  /** Etsy: beklenen kargo tarihi (unix saniye); bos olabilir */
  expected_ship_date?: number | null;
  /** Etsy: ilanin / varyasyonun SKU'su (bos olabilir) */
  sku?: string | null;
  product_id?: number;
  /** Secilen varyasyonlar ve kisisellestirme cevaplari */
  variations?: EtsyTransactionVariation[];
};

export type EtsyTransactionVariation = {
  property_id?: number;
  value_id?: number | null;
  formatted_name?: string | null;
  formatted_value?: string | null;
};

export type EtsyShopReceipt = {
  receipt_id: number;
  created_timestamp: number;
  status?: string;
  is_paid?: boolean;
  grandtotal: EtsyPrice;
  subtotal?: EtsyPrice;
  total_price?: EtsyPrice;
  total_shipping_cost?: EtsyPrice;
  total_tax_cost?: EtsyPrice;
  discount_amt?: EtsyPrice;
  is_shipped?: boolean;
  is_gift?: boolean;
  /** Alici ulkesi (ISO). Ad/e-posta/adres alanlari bilerek tanimlanmaz ve saklanmaz. */
  country_iso?: string | null;
  updated_timestamp?: number;
  transactions: EtsyTransaction[];
};

export type EtsyReceiptsPage = { count: number; results: EtsyShopReceipt[] };

/** GET /shops/{shop_id}/reviews (yalnizca API anahtari). Alici kimligi okunmaz/saklanmaz. */
export type EtsyShopReview = {
  shop_id?: number;
  listing_id: number;
  transaction_id?: number | null;
  buyer_user_id?: number | null;
  rating: number;
  review?: string | null;
  language?: string | null;
  image_url_fullxfull?: string | null;
  create_timestamp?: number;
  created_timestamp?: number;
  update_timestamp?: number;
  updated_timestamp?: number;
};
export type EtsyReviewsPage = { count: number; results: EtsyShopReview[] };

/** GET /shops/{shop_id}/payment-account/ledger-entries (kapsam transactions_r). Tutarlar isaretli, para biriminin en kucuk biriminde. */
export type EtsyLedgerEntryRaw = {
  entry_id: number | string;
  ledger_id?: number | string;
  sequence_number?: number;
  amount: number;
  currency?: string;
  description?: string | null;
  balance?: number | null;
  create_date?: number;
  created_timestamp?: number;
  /** Degerleri Etsy'de belgelenmemistir; sabit liste varsayilmaz. */
  ledger_type?: string | null;
  reference_type?: string | null;
  reference_id?: string | null;
  parent_entry_id?: number | string | null;
  payment_adjustments?: unknown[];
};
export type EtsyLedgerPage = { count: number; results: EtsyLedgerEntryRaw[] };

// --- Yazma yukleri -----------------------------------------------------------
// Kaynak: Etsy OpenAPI v3 (createDraftListing / updateListing gövde şemaları). Yalnızca şemanın izin verdiği alanlar.

/**
 * createDraftListing govdesi (application/x-www-form-urlencoded). Etsy: SKU, state ve (eski) kisisellestirme
 * alanlari bu uc noktada YOKTUR; fiyat/adet/SKU envanterle (updateListingInventory), kisisellestirme kendi
 * ucuyla gonderilir. Yeni ilan her zaman taslaktir.
 */
export type CreateDraftListingInput = {
  quantity: number;
  title: string;
  description: string;
  /** Ondalik dolar. TODO(verify): Etsy ornekleri tamsayi gosterebilir; fiyat zaten envanterle kesinlesir. */
  price: number;
  who_made: string;
  when_made: string;
  taxonomy_id: number;
  shipping_profile_id?: number;
  return_policy_id?: number;
  readiness_state_id?: number;
  shop_section_id?: number;
  materials?: string[];
  tags?: string[];
  styles?: string[];
  production_partner_ids?: number[];
  item_weight?: number;
  item_length?: number;
  item_width?: number;
  item_height?: number;
  item_weight_unit?: "oz" | "lb" | "g" | "kg";
  item_dimensions_unit?: "in" | "ft" | "mm" | "cm" | "m" | "yd" | "inches";
  is_supply: boolean;
  should_auto_renew?: boolean;
  is_taxable?: boolean;
  type?: "physical" | "download" | "both";
};

/**
 * updateListing govdesi (PATCH, form-urlencoded). Etsy'de guncellemede price/quantity/sku/styles/readiness_state_id
 * YOK; onlar envanter ya da olusturma ile gider. `state` bilerek yok: uygulama ilani yayinlamaz.
 */
export type UpdateListingInput = {
  image_ids?: number[];
  title?: string;
  description?: string;
  materials?: string[];
  should_auto_renew?: boolean;
  shipping_profile_id?: number;
  return_policy_id?: number;
  shop_section_id?: number;
  item_weight?: number;
  item_length?: number;
  item_width?: number;
  item_height?: number;
  item_weight_unit?: "oz" | "lb" | "g" | "kg";
  item_dimensions_unit?: "in" | "ft" | "mm" | "cm" | "m" | "yd" | "inches";
  is_taxable?: boolean;
  taxonomy_id?: number;
  tags?: string[];
  who_made?: string;
  when_made?: string;
  is_supply?: boolean;
  production_partner_ids?: number[];
  type?: "physical" | "download" | "both";
};

/** getSellerTaxonomyNodeProperties yaniti (GET /seller-taxonomy/nodes/{taxonomy_id}/properties). */
export type EtsyTaxonomyPropertyValue = {
  value_id: number | null;
  name: string;
  scale_id?: number | null;
  equal_to?: number[];
};

export type EtsyTaxonomyProperty = {
  property_id: number;
  name: string;
  display_name: string;
  scales?: { scale_id: number; display_name: string; description?: string }[];
  is_required: boolean;
  supports_attributes: boolean;
  supports_variations: boolean;
  is_multivalued: boolean;
  max_values_allowed?: number | null;
  possible_values?: EtsyTaxonomyPropertyValue[];
  selected_values?: EtsyTaxonomyPropertyValue[];
};

/** updateListingPersonalization govdesi (JSON). */
export type UpdatePersonalizationInput = {
  personalization_questions: {
    question_text: string;
    instructions?: string;
    question_type: "text_input" | "dropdown" | "unlabeled_upload" | "labeled_upload";
    required: boolean;
    max_allowed_characters?: number;
    max_allowed_files?: number;
    options?: { label: string }[];
  }[];
};

export type EtsyPersonalizationQuestion = UpdatePersonalizationInput["personalization_questions"][number] & {
  question_id?: number;
};
export type EtsyListingPersonalization = { personalization_questions: EtsyPersonalizationQuestion[] };

/** updateListingProperty govdesi (application/x-www-form-urlencoded; diziler virgulle ayrilir). */
export type UpdateListingPropertyInput = { value_ids: number[]; values: string[]; scale_id?: number };

export type EtsyListingVideo = {
  video_id: number;
  listing_id?: number;
  height?: number;
  width?: number;
  thumbnail_url?: string;
  video_url?: string;
  video_state?: string;
};

/** createListingTranslation / updateListingTranslation govdesi (form): title ve description zorunlu. */
export type ListingTranslationInput = { title: string; description: string; tags?: string[] };

/** updateVariationImages govdesi (JSON): mevcut varyasyon gorsellerinin yerine gecer; tek ozellik, tekrarsiz. */
export type UpdateVariationImagesInput = { variation_images: { property_id: number; value_id: number; image_id: number }[] };

export type UpdateInventoryInput = {
  products: {
    sku: string;
    property_values: {
      property_id: number;
      property_name: string;
      value_ids: number[];
      values: string[];
      scale_id?: number | null;
    }[];
    offerings: { price: number; quantity: number; is_enabled: boolean; readiness_state_id: number | null }[];
  }[];
  price_on_property?: number[];
  quantity_on_property?: number[];
  sku_on_property?: number[];
  readiness_state_on_property?: number[];
};
