import "server-only";
import { FEATURE_FOLDER_KINDS, featureFolderKey } from "@/lib/drive/feature-folders-core";
import { MOCKUP_BADGES_KEY } from "@/lib/mockups/badges";
import { MOCKUP_OPTION_KEYS } from "@/lib/profile-media/options";
import { COSTS_KEY, FEE_SETTING_KEYS, SETTING_KEYS } from "@/lib/settings";

// Reviewed columns only. Parent-first order also defines the order for an empty-target recovery.
// Every seller table must carry a workspace identifier.
export const SELLER_FIELDS = {
  Setting: ["workspaceId", "key", "value", "updatedAt"],
  CatalogCategory: ["workspaceId", "id", "name", "taxonomyId", "sortOrder", "createdAt"],
  CatalogSubcategory: ["workspaceId", "id", "categoryId", "name", "taxonomyId", "sortOrder", "createdAt"],
  CatalogBrandIdentity: ["workspaceId", "id", "name", "normalizedName", "createdAt"],
  CatalogBrand: ["workspaceId", "id", "categoryId", "identityId", "name", "sortOrder", "createdAt"],
  CatalogSubcategoryBrand: ["workspaceId", "subcategoryId", "brandId"],
  CatalogModel: [
    "workspaceId",
    "id", "subcategoryId", "brandId", "code", "name", "kind", "ageGroup", "audience", "printPlaces",
    "mockupViews", "sizes", "sizeChart", "fabric", "fit", "features", "care", "notes", "sortOrder",
    "createdAt", "updatedAt", "taxonomyId", "costs", "unavailable", "productSpec",
  ],
  CatalogSupplier: ["workspaceId", "id", "name", "normalizedName", "createdAt"],
  CatalogModelSupplier: ["workspaceId", "modelId", "supplierId"],
  MockupColor: ["workspaceId", "id", "name", "shade", "hex", "rank", "createdAt"],
  CatalogModelColor: ["workspaceId", "modelId", "colorId", "rank"],
  ModelMedia: [
    "workspaceId",
    "id", "modelId", "title", "fileName", "source", "chartKind", "mimeType", "sizeBytes", "width",
    "height", "rank", "include", "driveFileId", "status", "createdAt", "updatedAt",
  ],
  ListingProfile: ["homeShopId",
    "workspaceId", "titleTemplate",
    "id", "name", "isActive", "description", "price", "quantity", "sizeName", "sizeOptions",
    "colorName", "colorOptions", "taxonomyId", "shippingProfileId", "returnPolicyId",
    "readinessStateId", "productionPartnerIds", "materials", "whoMade", "whenMade", "isDigital",
    "tags", "styles", "isSupply", "itemWeight", "itemLength", "itemWidth", "itemHeight",
    "itemWeightUnit", "itemDimensionsUnit", "shouldAutoRenew", "isTaxable", "attributes",
    "personalization", "cellOverrides", "priceVaryOn", "sizeGroupPrices", "variationsJson",
    "baseCostCents", "buyerShippingCents", "notes", "driveFolderId", "fixedPhotosPosition",
    "catalogStyle", "catalogModels", "modelMediaOff", "catalogMaxSize", "createdAt", "updatedAt",
  ],
  ProfileMedia: [
    "workspaceId",
    "id", "profileId", "kind", "fileName", "originalName", "mimeType", "sizeBytes", "width", "height",
    "durationSec", "rank", "driveFileId", "status", "createdAt", "updatedAt",
  ],
  BlankMockup: [
    "workspaceId",
    "id", "profileId", "colorValue", "viewLabel", "viewNote", "garmentType", "genders", "placements",
    "views", "rank", "fileName", "originalName", "mimeType", "sizeBytes", "width", "height",
    "driveFileId", "status", "printAreas", "createdAt", "updatedAt",
  ],
  LibraryMockup: ["homeShopId",
    "workspaceId",
    "ageGroup", "angle", "categories", "themes", "id", "colorId", "viewLabel", "viewNote",
    "garmentType", "modelIds", "genders", "placements", "views", "rank", "fileName", "originalName",
    "mimeType", "sizeBytes", "width", "height", "driveFileId", "status", "printAreas", "createdAt",
    "updatedAt",
  ],
  ProfileMockupLink: ["workspaceId", "id", "profileId", "libraryMockupId", "colorValue", "rank", "isPrimary", "createdAt"],
  ProfileTranslation: [
    "workspaceId",
    "id", "profileId", "language", "title", "description", "tags", "createdAt", "updatedAt",
  ],
  Section: ["homeShopId",
    "workspaceId",
    "id", "categoryId", "name", "code", "etsySectionId", "origin", "etsyCreatedAt", "driveFolderId",
    "nextSkuNumber", "sortOrder", "isActive", "tags", "createdAt", "updatedAt",
  ],
  Sku: [
    "workspaceId",
    "id", "sectionId", "number", "code", "displayName", "inkTone", "driveFolderId", "status", "notes",
    "createdAt", "updatedAt",
  ],
  SkuDesign: ["workspaceId", "id", "skuId", "number", "inkTone", "originalName", "person", "createdAt", "updatedAt"],
  SkuFile: [
    "workspaceId",
    "id", "skuId", "designId", "role", "fileName", "originalName", "mimeType", "sizeBytes",
    "driveFileId", "status", "contentHash", "createdAt", "updatedAt",
  ],
  GeneratedMockup: [
    "workspaceId", "shopRecordId",
    "id", "skuId", "profileId", "runId", "designId", "designNumber", "blankMockupId", "driveFileId",
    "fileName", "sizeBytes", "selected", "rank", "status", "createdAt", "updatedAt",
  ],
  Listing: ["etsySectionOverride",
    "workspaceId", "shopRecordId",
    "id", "etsyListingId", "origin", "etsyCreatedAt", "title", "description", "price", "currencyCode",
    "quantity", "sku", "tags", "materials", "taxonomyId", "whoMade", "whenMade", "isSupply",
    "isDigital", "productionPartnerIds", "shippingProfileId", "returnPolicyId", "readinessStateId",
    "personalization", "styles", "itemWeight", "itemLength", "itemWidth", "itemHeight",
    "itemWeightUnit", "itemDimensionsUnit", "shouldAutoRenew", "videoDriveFileId", "isTaxable",
    "attributes", "priceMatrix", "priceVaryOn", "lockedGroups", "profileId", "sectionId", "skuId",
    "state", "syncStatus", "syncError", "lastSyncedAt", "adsEnabled", "etsyMissingAt", "pushLog",
    "lastPushMode", "etsyVideoId", "etsyVideoDriveFileId", "createdAt", "updatedAt",
  ],
  ListingImage: [
    "workspaceId", "shopRecordId",
    "id", "listingId", "url", "etsyImageId", "rank", "altText", "driveFileId", "source", "colorValue",
    "createdAt",
  ],
  ListingVariation: [
    "workspaceId", "shopRecordId",
    "id", "listingId", "propertyName", "value", "price", "quantity", "sku", "isEnabled", "position",
  ],
  ListingTranslation: [
    "workspaceId", "shopRecordId",
    "id", "listingId", "language", "title", "description", "tags", "source", "etsySyncedAt",
    "createdAt", "updatedAt",
  ],
  SaleOrder: [
    "workspaceId", "shopRecordId",
    "id", "createdAt", "status", "isPaid", "subtotalCents", "shippingCents", "taxCents",
    "discountCents", "refundCents", "totalCents", "currency", "syncedAt",
  ],
  SaleItem: [
    "workspaceId", "shopRecordId",
    "id", "orderId", "etsyListingId", "title", "quantity", "priceCents", "shippingCents", "sku",
    "variations",
  ],
  AdsSpend: [
    "workspaceId", "shopRecordId",
    "id", "periodStart", "periodEnd", "etsyListingId", "title", "views", "clicks", "orders",
    "revenueCents", "spendCents", "createdAt",
  ],
  NicheSearch: ["workspaceId", "id", "keyword", "total", "score", "metrics", "top", "createdAt"],
  NicheIdea: ["workspaceId", "id", "keyword", "seasonKey", "status", "priority", "notes", "createdAt", "updatedAt"],
  DesignSpec: [
    "workspaceId",
    "id", "name", "kind", "parts", "fields", "promptNotes", "instructions", "samples", "createdAt",
    "updatedAt",
  ],
  DesignPrompt: [
    "workspaceId",
    "id", "keyword", "title", "prompt", "style", "text", "placement", "ideaId", "specId", "source",
    "status", "createdAt", "updatedAt",
  ],
  StudioImage: [
    "workspaceId",
    "id", "promptId", "parentId", "variant", "model", "imageSize", "aspectRatio", "background",
    "driveFileId", "mimeType", "sizeBytes", "status", "error", "costUsd", "sampleLabel",
    "exportedSkuId", "createdAt",
  ],
  DesignTemplate: [
    "workspaceId",
    "id", "name", "promptId", "specId", "width", "height", "images", "layers", "fields", "samples",
    "createdAt", "updatedAt",
  ],
  CustomFont: ["workspaceId", "id", "family", "fileName", "driveFileId", "mimeType", "sizeBytes", "createdAt"],
  TrashEntry: [
    "workspaceId", "shopRecordId",
    "id", "kind", "label", "summary", "snapshot", "driveFileIds", "driveFolderIds",
    "etsyDraftsDeleted", "deletedAt", "expiresAt",
  ],
  ActivityLog: ["workspaceId", "shopRecordId", "id", "createdAt", "action", "entityType", "entityId", "label", "details", "level"],
  SyncRun: ["workspaceId", "shopRecordId", "id", "kind", "phase", "trigger", "status", "summary", "startedAt", "finishedAt"],
  Notification: ["workspaceId", "shopRecordId", "accountId", "id", "kind", "vars", "href", "dedupeKey", "readAt", "createdAt"],
  ShopProfileConfig: ["id", "workspaceId", "shopRecordId", "profileId", "overrides", "updatedAt"],
  ShopGroup: ["id","workspaceId","name","shopIds"],
  ResourceGrant: ["id","workspaceId","kind","resourceId","target"],
  ShopSection: ["id", "workspaceId", "shopRecordId", "sectionId", "etsySectionId", "origin", "etsyCreatedAt"],
  AuthWorkspaceShopExpense: [
    "workspaceId", "shopRecordId", "from", "to", "currency", "etsyFees", "production", "shipping",
    "ads", "other", "updatedAt",
  ],
  AuthWorkspaceShopSetting: ["workspaceId", "shopRecordId", "key", "value", "updatedAt"],
} as const;

export type SellerTable = keyof typeof SELLER_FIELDS;
export const SELLER_TABLES = Object.keys(SELLER_FIELDS) as SellerTable[];

// Platform-only. Shop identity is checked as metadata and is never recreated from a seller file.
export const PLATFORM_TABLES = [
  "AuthAuthenticator","AuthChallenge","TeamAssignment","TeamRole","TeamInvitation","TeamEvent",
  "AuthAccount", "AuthMembership", "AuthSession", "AuthRateLimit", "AuthWorkspace",
  "AuthWorkspaceShop", "AuthWorkspaceShopCredential", "EtsyConnection", "GoogleConnection",
] as const;

export const SHOP_KEYS: readonly string[] = [
  ...Object.values(SETTING_KEYS), ...Object.values(FEE_SETTING_KEYS), COSTS_KEY,
];

export const OWNER_KEYS: readonly string[] = [
  ...SHOP_KEYS, ...Object.values(MOCKUP_OPTION_KEYS), MOCKUP_BADGES_KEY, "mockup_color_sort",
  ...FEATURE_FOLDER_KINDS.map(featureFolderKey), "sales_synced_at", "notify_receipts_since", "notify_receipts_checked_at",
];
