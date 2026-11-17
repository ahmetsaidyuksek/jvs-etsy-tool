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
};

export type EtsyShopReceipt = {
  receipt_id: number;
  created_timestamp: number;
  status?: string;
  is_paid?: boolean;
  grandtotal: EtsyPrice;
  subtotal?: EtsyPrice;
  total_price?: EtsyPrice;
  transactions: EtsyTransaction[];
};

export type EtsyReceiptsPage = { count: number; results: EtsyShopReceipt[] };

// --- Yazma yukleri -----------------------------------------------------------

export type CreateDraftListingInput = {
  title: string;
  description: string;
  /** Ondalik dolar */
  price: number;
  quantity: number;
  who_made: string;
  when_made: string;
  taxonomy_id: number;
  shipping_profile_id?: number;
  return_policy_id?: number;
  readiness_state_id?: number;
  production_partner_ids?: number[];
  tags?: string[];
  materials?: string[];
  is_supply: boolean;
  type?: "physical" | "download";
  sku?: string[];
  styles?: string[];
  item_weight?: number;
  item_length?: number;
  item_width?: number;
  item_height?: number;
  item_weight_unit?: "oz" | "lb" | "g" | "kg";
  item_dimensions_unit?: "in" | "ft" | "mm" | "cm" | "m" | "yd" | "inches";
  should_auto_renew?: boolean;
  is_taxable?: boolean;
  /**
   * ESKI tek-alanli kisisellestirme. TODO(verify): Etsy bu alanlari kullanimdan kaldirdi (olusturma/guncellemede hata
   * verebilir); varsayilan olarak GONDERILMEZ, bkz. buildPayload(legacyPersonalization).
   */
  is_personalizable?: boolean;
  personalization_is_required?: boolean;
  personalization_char_count_max?: number;
  personalization_instructions?: string;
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

/** updateListingPersonalization govdesi. */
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

/** updateListingProperty govdesi (application/x-www-form-urlencoded). */
export type UpdateListingPropertyInput = { value_ids: number[]; values: string[]; scale_id?: number };

export type UpdateListingInput = Partial<CreateDraftListingInput> & {
  state?: "active" | "inactive" | "draft";
};

export type UpdateInventoryInput = {
  products: {
    sku: string;
    property_values: {
      property_id: number;
      property_name: string;
      value_ids: number[];
      values: string[];
    }[];
    offerings: { price: number; quantity: number; is_enabled: boolean }[];
  }[];
  price_on_property?: number[];
  quantity_on_property?: number[];
  sku_on_property?: number[];
};
