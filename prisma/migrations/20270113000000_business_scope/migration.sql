-- Preserve the original private workspace. Never infer a legacy shop from registration order.
-- Unbound legacy rows keep an empty shop id and remain inaccessible from shop workflows.
ALTER TABLE "Listing" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "Listing" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "Listing" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1;
CREATE INDEX "Listing_workspaceId_shopRecordId_idx" ON "Listing"(workspaceId, shopRecordId);
DROP INDEX IF EXISTS "Listing_skuId_profileId_key";
CREATE UNIQUE INDEX "Listing_workspaceId_shopRecordId_skuId_profileId_key" ON "Listing"(workspaceId, shopRecordId, skuId, profileId);
ALTER TABLE "ListingImage" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "ListingImage" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "ListingImage" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1;
CREATE INDEX "ListingImage_workspaceId_shopRecordId_idx" ON "ListingImage"(workspaceId, shopRecordId);
ALTER TABLE "ListingVariation" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "ListingVariation" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "ListingVariation" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1;
CREATE INDEX "ListingVariation_workspaceId_shopRecordId_idx" ON "ListingVariation"(workspaceId, shopRecordId);
ALTER TABLE "GoogleConnection" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "GoogleConnection_workspaceId_idx" ON "GoogleConnection"(workspaceId);
ALTER TABLE "Setting" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "Setting_workspaceId_idx" ON "Setting"(workspaceId);
ALTER TABLE "ListingProfile" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "ListingProfile" ADD COLUMN "titleTemplate" TEXT NOT NULL DEFAULT '';
CREATE INDEX "ListingProfile_workspaceId_idx" ON "ListingProfile"(workspaceId);
DROP INDEX IF EXISTS "ListingProfile_name_key";
CREATE UNIQUE INDEX "ListingProfile_workspaceId_name_key" ON "ListingProfile"(workspaceId, name);
ALTER TABLE "ProfileMedia" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "ProfileMedia_workspaceId_idx" ON "ProfileMedia"(workspaceId);
ALTER TABLE "BlankMockup" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "BlankMockup_workspaceId_idx" ON "BlankMockup"(workspaceId);
ALTER TABLE "MockupColor" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "MockupColor_workspaceId_idx" ON "MockupColor"(workspaceId);
DROP INDEX IF EXISTS "MockupColor_name_key";
CREATE UNIQUE INDEX "MockupColor_workspaceId_name_key" ON "MockupColor"(workspaceId, name);
ALTER TABLE "LibraryMockup" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "LibraryMockup_workspaceId_idx" ON "LibraryMockup"(workspaceId);
ALTER TABLE "ProfileMockupLink" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "ProfileMockupLink_workspaceId_idx" ON "ProfileMockupLink"(workspaceId);
ALTER TABLE "Section" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "Section_workspaceId_idx" ON "Section"(workspaceId);
DROP INDEX IF EXISTS "Section_name_key";
CREATE UNIQUE INDEX "Section_workspaceId_name_key" ON "Section"(workspaceId, name);
DROP INDEX IF EXISTS "Section_code_key";
CREATE UNIQUE INDEX "Section_workspaceId_code_key" ON "Section"(workspaceId, code);
DROP INDEX IF EXISTS "Section_etsySectionId_key";
CREATE UNIQUE INDEX "Section_workspaceId_etsySectionId_key" ON "Section"(workspaceId, etsySectionId);
ALTER TABLE "Sku" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "Sku_workspaceId_idx" ON "Sku"(workspaceId);
DROP INDEX IF EXISTS "Sku_code_key";
CREATE UNIQUE INDEX "Sku_workspaceId_code_key" ON "Sku"(workspaceId, code);
ALTER TABLE "SkuDesign" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "SkuDesign_workspaceId_idx" ON "SkuDesign"(workspaceId);
ALTER TABLE "SkuFile" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "SkuFile_workspaceId_idx" ON "SkuFile"(workspaceId);
ALTER TABLE "GeneratedMockup" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "GeneratedMockup" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "GeneratedMockup" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1;
CREATE INDEX "GeneratedMockup_workspaceId_shopRecordId_idx" ON "GeneratedMockup"(workspaceId, shopRecordId);
ALTER TABLE "TrashEntry" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "TrashEntry" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "TrashEntry" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1 AND kind IN ('listing','listings');
CREATE INDEX "TrashEntry_workspaceId_shopRecordId_idx" ON "TrashEntry"(workspaceId, shopRecordId);
ALTER TABLE "ActivityLog" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "ActivityLog" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
CREATE INDEX "ActivityLog_workspaceId_shopRecordId_idx" ON "ActivityLog"(workspaceId, shopRecordId);
ALTER TABLE "SyncRun" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "SyncRun" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "SyncRun" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1;
CREATE INDEX "SyncRun_workspaceId_shopRecordId_idx" ON "SyncRun"(workspaceId, shopRecordId);
ALTER TABLE "ProfileTranslation" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "ProfileTranslation_workspaceId_idx" ON "ProfileTranslation"(workspaceId);
ALTER TABLE "ListingTranslation" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "ListingTranslation" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "ListingTranslation" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1;
CREATE INDEX "ListingTranslation_workspaceId_shopRecordId_idx" ON "ListingTranslation"(workspaceId, shopRecordId);
ALTER TABLE "NicheSearch" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "NicheSearch_workspaceId_idx" ON "NicheSearch"(workspaceId);
ALTER TABLE "NicheIdea" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "NicheIdea_workspaceId_idx" ON "NicheIdea"(workspaceId);
DROP INDEX IF EXISTS "NicheIdea_keyword_key";
CREATE UNIQUE INDEX "NicheIdea_workspaceId_keyword_key" ON "NicheIdea"(workspaceId, keyword);
ALTER TABLE "CatalogModelColor" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CatalogModelColor_workspaceId_idx" ON "CatalogModelColor"(workspaceId);
ALTER TABLE "Notification" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "Notification" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Notification" ADD COLUMN "accountId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "Notification_workspaceId_shopRecordId_idx" ON "Notification"(workspaceId, shopRecordId);
ALTER TABLE "CatalogCategory" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CatalogCategory_workspaceId_idx" ON "CatalogCategory"(workspaceId);
DROP INDEX IF EXISTS "CatalogCategory_name_key";
CREATE UNIQUE INDEX "CatalogCategory_workspaceId_name_key" ON "CatalogCategory"(workspaceId, name);
ALTER TABLE "CatalogSubcategory" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CatalogSubcategory_workspaceId_idx" ON "CatalogSubcategory"(workspaceId);
ALTER TABLE "CatalogBrandIdentity" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CatalogBrandIdentity_workspaceId_idx" ON "CatalogBrandIdentity"(workspaceId);
DROP INDEX IF EXISTS "CatalogBrandIdentity_normalizedName_key";
CREATE UNIQUE INDEX "CatalogBrandIdentity_workspaceId_normalizedName_key" ON "CatalogBrandIdentity"(workspaceId, normalizedName);
ALTER TABLE "CatalogBrand" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CatalogBrand_workspaceId_idx" ON "CatalogBrand"(workspaceId);
ALTER TABLE "CatalogSubcategoryBrand" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CatalogSubcategoryBrand_workspaceId_idx" ON "CatalogSubcategoryBrand"(workspaceId);
ALTER TABLE "CatalogModel" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CatalogModel_workspaceId_idx" ON "CatalogModel"(workspaceId);
ALTER TABLE "DesignSpec" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "DesignSpec_workspaceId_idx" ON "DesignSpec"(workspaceId);
DROP INDEX IF EXISTS "DesignSpec_name_key";
CREATE UNIQUE INDEX "DesignSpec_workspaceId_name_key" ON "DesignSpec"(workspaceId, name);
ALTER TABLE "DesignPrompt" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "DesignPrompt_workspaceId_idx" ON "DesignPrompt"(workspaceId);
ALTER TABLE "StudioImage" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "StudioImage_workspaceId_idx" ON "StudioImage"(workspaceId);
ALTER TABLE "DesignTemplate" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "DesignTemplate_workspaceId_idx" ON "DesignTemplate"(workspaceId);
ALTER TABLE "CustomFont" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CustomFont_workspaceId_idx" ON "CustomFont"(workspaceId);
DROP INDEX IF EXISTS "CustomFont_family_key";
CREATE UNIQUE INDEX "CustomFont_workspaceId_family_key" ON "CustomFont"(workspaceId, family);
ALTER TABLE "ModelMedia" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "ModelMedia_workspaceId_idx" ON "ModelMedia"(workspaceId);
ALTER TABLE "SaleOrder" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "SaleOrder" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "SaleOrder" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1;
CREATE INDEX "SaleOrder_workspaceId_shopRecordId_idx" ON "SaleOrder"(workspaceId, shopRecordId);
ALTER TABLE "SaleItem" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "SaleItem" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "SaleItem" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1;
CREATE INDEX "SaleItem_workspaceId_shopRecordId_idx" ON "SaleItem"(workspaceId, shopRecordId);
ALTER TABLE "AdsSpend" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE "AdsSpend" ADD COLUMN "shopRecordId" TEXT NOT NULL DEFAULT '';
UPDATE "AdsSpend" SET "shopRecordId" = (SELECT id FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy') WHERE (SELECT count(*) FROM AuthWorkspaceShop WHERE workspaceId='owner' AND source='legacy')=1;
CREATE INDEX "AdsSpend_workspaceId_shopRecordId_idx" ON "AdsSpend"(workspaceId, shopRecordId);
ALTER TABLE "CatalogSupplier" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CatalogSupplier_workspaceId_idx" ON "CatalogSupplier"(workspaceId);
DROP INDEX IF EXISTS "CatalogSupplier_normalizedName_key";
CREATE UNIQUE INDEX "CatalogSupplier_workspaceId_normalizedName_key" ON "CatalogSupplier"(workspaceId, normalizedName);
ALTER TABLE "CatalogModelSupplier" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "CatalogModelSupplier_workspaceId_idx" ON "CatalogModelSupplier"(workspaceId);
CREATE TABLE "ShopProfileConfig" ("id" TEXT NOT NULL PRIMARY KEY, "workspaceId" TEXT NOT NULL, "shopRecordId" TEXT NOT NULL, "profileId" TEXT NOT NULL REFERENCES "ListingProfile"("id") ON DELETE CASCADE, "overrides" TEXT NOT NULL, "updatedAt" DATETIME NOT NULL, FOREIGN KEY ("workspaceId","shopRecordId") REFERENCES "AuthWorkspaceShop"("workspaceId","id") ON DELETE RESTRICT);
CREATE UNIQUE INDEX "ShopProfileConfig_workspaceId_shopRecordId_profileId_key" ON "ShopProfileConfig"(workspaceId,shopRecordId,profileId);
CREATE TABLE "ShopSection" ("id" TEXT NOT NULL PRIMARY KEY, "workspaceId" TEXT NOT NULL, "shopRecordId" TEXT NOT NULL, "sectionId" TEXT NOT NULL REFERENCES "Section"("id") ON DELETE CASCADE, "etsySectionId" TEXT NOT NULL, "origin" TEXT NOT NULL, "etsyCreatedAt" DATETIME, FOREIGN KEY ("workspaceId","shopRecordId") REFERENCES "AuthWorkspaceShop"("workspaceId","id") ON DELETE RESTRICT);
CREATE UNIQUE INDEX "ShopSection_workspaceId_shopRecordId_sectionId_key" ON "ShopSection"(workspaceId,shopRecordId,sectionId);
CREATE UNIQUE INDEX "ShopSection_workspaceId_shopRecordId_etsySectionId_key" ON "ShopSection"(workspaceId,shopRecordId,etsySectionId);
CREATE TRIGGER "Listing_scope_insert" BEFORE INSERT ON "Listing"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
  OR (NEW.sectionId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Section" WHERE id = NEW.sectionId AND workspaceId = NEW.workspaceId))
  OR (NEW.skuId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Sku" WHERE id = NEW.skuId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid Listing ownership'); END;
CREATE TRIGGER "Listing_scope_update" BEFORE UPDATE ON "Listing"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
  OR (NEW.sectionId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Section" WHERE id = NEW.sectionId AND workspaceId = NEW.workspaceId))
  OR (NEW.skuId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Sku" WHERE id = NEW.skuId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid Listing ownership'); END;
CREATE TRIGGER "ListingImage_scope_insert" BEFORE INSERT ON "ListingImage"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.listingId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Listing" WHERE id = NEW.listingId AND workspaceId = NEW.workspaceId AND shopRecordId = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid ListingImage ownership'); END;
CREATE TRIGGER "ListingImage_scope_update" BEFORE UPDATE ON "ListingImage"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.listingId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Listing" WHERE id = NEW.listingId AND workspaceId = NEW.workspaceId AND shopRecordId = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid ListingImage ownership'); END;
CREATE TRIGGER "ListingVariation_scope_insert" BEFORE INSERT ON "ListingVariation"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.listingId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Listing" WHERE id = NEW.listingId AND workspaceId = NEW.workspaceId AND shopRecordId = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid ListingVariation ownership'); END;
CREATE TRIGGER "ListingVariation_scope_update" BEFORE UPDATE ON "ListingVariation"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.listingId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Listing" WHERE id = NEW.listingId AND workspaceId = NEW.workspaceId AND shopRecordId = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid ListingVariation ownership'); END;
CREATE TRIGGER "GoogleConnection_scope_insert" BEFORE INSERT ON "GoogleConnection"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid GoogleConnection ownership'); END;
CREATE TRIGGER "GoogleConnection_scope_update" BEFORE UPDATE ON "GoogleConnection"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid GoogleConnection ownership'); END;
CREATE TRIGGER "Setting_scope_insert" BEFORE INSERT ON "Setting"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid Setting ownership'); END;
CREATE TRIGGER "Setting_scope_update" BEFORE UPDATE ON "Setting"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid Setting ownership'); END;
CREATE TRIGGER "ListingProfile_scope_insert" BEFORE INSERT ON "ListingProfile"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ListingProfile ownership'); END;
CREATE TRIGGER "ListingProfile_scope_update" BEFORE UPDATE ON "ListingProfile"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ListingProfile ownership'); END;
CREATE TRIGGER "ProfileMedia_scope_insert" BEFORE INSERT ON "ProfileMedia"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ProfileMedia ownership'); END;
CREATE TRIGGER "ProfileMedia_scope_update" BEFORE UPDATE ON "ProfileMedia"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ProfileMedia ownership'); END;
CREATE TRIGGER "BlankMockup_scope_insert" BEFORE INSERT ON "BlankMockup"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid BlankMockup ownership'); END;
CREATE TRIGGER "BlankMockup_scope_update" BEFORE UPDATE ON "BlankMockup"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid BlankMockup ownership'); END;
CREATE TRIGGER "MockupColor_scope_insert" BEFORE INSERT ON "MockupColor"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid MockupColor ownership'); END;
CREATE TRIGGER "MockupColor_scope_update" BEFORE UPDATE ON "MockupColor"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid MockupColor ownership'); END;
CREATE TRIGGER "LibraryMockup_scope_insert" BEFORE INSERT ON "LibraryMockup"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.colorId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "MockupColor" WHERE id = NEW.colorId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid LibraryMockup ownership'); END;
CREATE TRIGGER "LibraryMockup_scope_update" BEFORE UPDATE ON "LibraryMockup"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.colorId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "MockupColor" WHERE id = NEW.colorId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid LibraryMockup ownership'); END;
CREATE TRIGGER "ProfileMockupLink_scope_insert" BEFORE INSERT ON "ProfileMockupLink"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
  OR (NEW.libraryMockupId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "LibraryMockup" WHERE id = NEW.libraryMockupId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ProfileMockupLink ownership'); END;
CREATE TRIGGER "ProfileMockupLink_scope_update" BEFORE UPDATE ON "ProfileMockupLink"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
  OR (NEW.libraryMockupId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "LibraryMockup" WHERE id = NEW.libraryMockupId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ProfileMockupLink ownership'); END;
CREATE TRIGGER "Section_scope_insert" BEFORE INSERT ON "Section"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid Section ownership'); END;
CREATE TRIGGER "Section_scope_update" BEFORE UPDATE ON "Section"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid Section ownership'); END;
CREATE TRIGGER "Sku_scope_insert" BEFORE INSERT ON "Sku"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.sectionId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Section" WHERE id = NEW.sectionId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid Sku ownership'); END;
CREATE TRIGGER "Sku_scope_update" BEFORE UPDATE ON "Sku"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.sectionId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Section" WHERE id = NEW.sectionId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid Sku ownership'); END;
CREATE TRIGGER "SkuDesign_scope_insert" BEFORE INSERT ON "SkuDesign"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.skuId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Sku" WHERE id = NEW.skuId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid SkuDesign ownership'); END;
CREATE TRIGGER "SkuDesign_scope_update" BEFORE UPDATE ON "SkuDesign"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.skuId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Sku" WHERE id = NEW.skuId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid SkuDesign ownership'); END;
CREATE TRIGGER "SkuFile_scope_insert" BEFORE INSERT ON "SkuFile"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.skuId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Sku" WHERE id = NEW.skuId AND workspaceId = NEW.workspaceId))
  OR (NEW.designId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "SkuDesign" WHERE id = NEW.designId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid SkuFile ownership'); END;
CREATE TRIGGER "SkuFile_scope_update" BEFORE UPDATE ON "SkuFile"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.skuId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Sku" WHERE id = NEW.skuId AND workspaceId = NEW.workspaceId))
  OR (NEW.designId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "SkuDesign" WHERE id = NEW.designId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid SkuFile ownership'); END;
CREATE TRIGGER "GeneratedMockup_scope_insert" BEFORE INSERT ON "GeneratedMockup"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.skuId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Sku" WHERE id = NEW.skuId AND workspaceId = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid GeneratedMockup ownership'); END;
CREATE TRIGGER "GeneratedMockup_scope_update" BEFORE UPDATE ON "GeneratedMockup"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.skuId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Sku" WHERE id = NEW.skuId AND workspaceId = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid GeneratedMockup ownership'); END;
CREATE TRIGGER "TrashEntry_scope_insert" BEFORE INSERT ON "TrashEntry"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.shopRecordId <> '' AND NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid TrashEntry ownership'); END;
CREATE TRIGGER "TrashEntry_scope_update" BEFORE UPDATE ON "TrashEntry"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.shopRecordId <> '' AND NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid TrashEntry ownership'); END;
CREATE TRIGGER "ActivityLog_scope_insert" BEFORE INSERT ON "ActivityLog"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.shopRecordId <> '' AND NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid ActivityLog ownership'); END;
CREATE TRIGGER "ActivityLog_scope_update" BEFORE UPDATE ON "ActivityLog"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.shopRecordId <> '' AND NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid ActivityLog ownership'); END;
CREATE TRIGGER "SyncRun_scope_insert" BEFORE INSERT ON "SyncRun"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid SyncRun ownership'); END;
CREATE TRIGGER "SyncRun_scope_update" BEFORE UPDATE ON "SyncRun"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid SyncRun ownership'); END;
CREATE TRIGGER "ProfileTranslation_scope_insert" BEFORE INSERT ON "ProfileTranslation"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ProfileTranslation ownership'); END;
CREATE TRIGGER "ProfileTranslation_scope_update" BEFORE UPDATE ON "ProfileTranslation"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ProfileTranslation ownership'); END;
CREATE TRIGGER "ListingTranslation_scope_insert" BEFORE INSERT ON "ListingTranslation"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.listingId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Listing" WHERE id = NEW.listingId AND workspaceId = NEW.workspaceId AND shopRecordId = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid ListingTranslation ownership'); END;
CREATE TRIGGER "ListingTranslation_scope_update" BEFORE UPDATE ON "ListingTranslation"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.listingId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Listing" WHERE id = NEW.listingId AND workspaceId = NEW.workspaceId AND shopRecordId = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid ListingTranslation ownership'); END;
CREATE TRIGGER "NicheSearch_scope_insert" BEFORE INSERT ON "NicheSearch"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid NicheSearch ownership'); END;
CREATE TRIGGER "NicheSearch_scope_update" BEFORE UPDATE ON "NicheSearch"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid NicheSearch ownership'); END;
CREATE TRIGGER "NicheIdea_scope_insert" BEFORE INSERT ON "NicheIdea"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid NicheIdea ownership'); END;
CREATE TRIGGER "NicheIdea_scope_update" BEFORE UPDATE ON "NicheIdea"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid NicheIdea ownership'); END;
CREATE TRIGGER "CatalogModelColor_scope_insert" BEFORE INSERT ON "CatalogModelColor"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.modelId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogModel" WHERE id = NEW.modelId AND workspaceId = NEW.workspaceId))
  OR (NEW.colorId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "MockupColor" WHERE id = NEW.colorId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogModelColor ownership'); END;
CREATE TRIGGER "CatalogModelColor_scope_update" BEFORE UPDATE ON "CatalogModelColor"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.modelId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogModel" WHERE id = NEW.modelId AND workspaceId = NEW.workspaceId))
  OR (NEW.colorId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "MockupColor" WHERE id = NEW.colorId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogModelColor ownership'); END;
CREATE TRIGGER "Notification_scope_insert" BEFORE INSERT ON "Notification"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.shopRecordId <> '' AND NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NOT EXISTS (SELECT 1 FROM AuthMembership WHERE workspaceId = NEW.workspaceId AND accountId = NEW.accountId))
BEGIN SELECT RAISE(ABORT, 'Invalid Notification ownership'); END;
CREATE TRIGGER "Notification_scope_update" BEFORE UPDATE ON "Notification"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (OLD.accountId <> NEW.accountId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.shopRecordId <> '' AND NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NOT EXISTS (SELECT 1 FROM AuthMembership WHERE workspaceId = NEW.workspaceId AND accountId = NEW.accountId))
BEGIN SELECT RAISE(ABORT, 'Invalid Notification ownership'); END;
CREATE TRIGGER "CatalogCategory_scope_insert" BEFORE INSERT ON "CatalogCategory"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogCategory ownership'); END;
CREATE TRIGGER "CatalogCategory_scope_update" BEFORE UPDATE ON "CatalogCategory"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogCategory ownership'); END;
CREATE TRIGGER "CatalogSubcategory_scope_insert" BEFORE INSERT ON "CatalogSubcategory"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.categoryId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogCategory" WHERE id = NEW.categoryId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogSubcategory ownership'); END;
CREATE TRIGGER "CatalogSubcategory_scope_update" BEFORE UPDATE ON "CatalogSubcategory"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.categoryId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogCategory" WHERE id = NEW.categoryId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogSubcategory ownership'); END;
CREATE TRIGGER "CatalogBrandIdentity_scope_insert" BEFORE INSERT ON "CatalogBrandIdentity"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogBrandIdentity ownership'); END;
CREATE TRIGGER "CatalogBrandIdentity_scope_update" BEFORE UPDATE ON "CatalogBrandIdentity"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogBrandIdentity ownership'); END;
CREATE TRIGGER "CatalogBrand_scope_insert" BEFORE INSERT ON "CatalogBrand"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.categoryId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogCategory" WHERE id = NEW.categoryId AND workspaceId = NEW.workspaceId))
  OR (NEW.identityId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogBrandIdentity" WHERE id = NEW.identityId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogBrand ownership'); END;
CREATE TRIGGER "CatalogBrand_scope_update" BEFORE UPDATE ON "CatalogBrand"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.categoryId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogCategory" WHERE id = NEW.categoryId AND workspaceId = NEW.workspaceId))
  OR (NEW.identityId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogBrandIdentity" WHERE id = NEW.identityId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogBrand ownership'); END;
CREATE TRIGGER "CatalogSubcategoryBrand_scope_insert" BEFORE INSERT ON "CatalogSubcategoryBrand"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.subcategoryId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogSubcategory" WHERE id = NEW.subcategoryId AND workspaceId = NEW.workspaceId))
  OR (NEW.brandId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogBrand" WHERE id = NEW.brandId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogSubcategoryBrand ownership'); END;
CREATE TRIGGER "CatalogSubcategoryBrand_scope_update" BEFORE UPDATE ON "CatalogSubcategoryBrand"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.subcategoryId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogSubcategory" WHERE id = NEW.subcategoryId AND workspaceId = NEW.workspaceId))
  OR (NEW.brandId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogBrand" WHERE id = NEW.brandId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogSubcategoryBrand ownership'); END;
CREATE TRIGGER "CatalogModel_scope_insert" BEFORE INSERT ON "CatalogModel"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.subcategoryId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogSubcategory" WHERE id = NEW.subcategoryId AND workspaceId = NEW.workspaceId))
  OR (NEW.brandId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogBrand" WHERE id = NEW.brandId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogModel ownership'); END;
CREATE TRIGGER "CatalogModel_scope_update" BEFORE UPDATE ON "CatalogModel"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.subcategoryId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogSubcategory" WHERE id = NEW.subcategoryId AND workspaceId = NEW.workspaceId))
  OR (NEW.brandId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogBrand" WHERE id = NEW.brandId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogModel ownership'); END;
CREATE TRIGGER "DesignSpec_scope_insert" BEFORE INSERT ON "DesignSpec"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid DesignSpec ownership'); END;
CREATE TRIGGER "DesignSpec_scope_update" BEFORE UPDATE ON "DesignSpec"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid DesignSpec ownership'); END;
CREATE TRIGGER "DesignPrompt_scope_insert" BEFORE INSERT ON "DesignPrompt"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.specId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "DesignSpec" WHERE id = NEW.specId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid DesignPrompt ownership'); END;
CREATE TRIGGER "DesignPrompt_scope_update" BEFORE UPDATE ON "DesignPrompt"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.specId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "DesignSpec" WHERE id = NEW.specId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid DesignPrompt ownership'); END;
CREATE TRIGGER "StudioImage_scope_insert" BEFORE INSERT ON "StudioImage"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.promptId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "DesignPrompt" WHERE id = NEW.promptId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid StudioImage ownership'); END;
CREATE TRIGGER "StudioImage_scope_update" BEFORE UPDATE ON "StudioImage"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.promptId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "DesignPrompt" WHERE id = NEW.promptId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid StudioImage ownership'); END;
CREATE TRIGGER "DesignTemplate_scope_insert" BEFORE INSERT ON "DesignTemplate"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid DesignTemplate ownership'); END;
CREATE TRIGGER "DesignTemplate_scope_update" BEFORE UPDATE ON "DesignTemplate"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid DesignTemplate ownership'); END;
CREATE TRIGGER "CustomFont_scope_insert" BEFORE INSERT ON "CustomFont"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CustomFont ownership'); END;
CREATE TRIGGER "CustomFont_scope_update" BEFORE UPDATE ON "CustomFont"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CustomFont ownership'); END;
CREATE TRIGGER "ModelMedia_scope_insert" BEFORE INSERT ON "ModelMedia"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.modelId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogModel" WHERE id = NEW.modelId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ModelMedia ownership'); END;
CREATE TRIGGER "ModelMedia_scope_update" BEFORE UPDATE ON "ModelMedia"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.modelId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogModel" WHERE id = NEW.modelId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ModelMedia ownership'); END;
CREATE TRIGGER "SaleOrder_scope_insert" BEFORE INSERT ON "SaleOrder"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid SaleOrder ownership'); END;
CREATE TRIGGER "SaleOrder_scope_update" BEFORE UPDATE ON "SaleOrder"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid SaleOrder ownership'); END;
CREATE TRIGGER "SaleItem_scope_insert" BEFORE INSERT ON "SaleItem"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.orderId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "SaleOrder" WHERE id = NEW.orderId AND workspaceId = NEW.workspaceId AND shopRecordId = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid SaleItem ownership'); END;
CREATE TRIGGER "SaleItem_scope_update" BEFORE UPDATE ON "SaleItem"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.orderId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "SaleOrder" WHERE id = NEW.orderId AND workspaceId = NEW.workspaceId AND shopRecordId = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid SaleItem ownership'); END;
CREATE TRIGGER "AdsSpend_scope_insert" BEFORE INSERT ON "AdsSpend"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid AdsSpend ownership'); END;
CREATE TRIGGER "AdsSpend_scope_update" BEFORE UPDATE ON "AdsSpend"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
BEGIN SELECT RAISE(ABORT, 'Invalid AdsSpend ownership'); END;
CREATE TRIGGER "CatalogSupplier_scope_insert" BEFORE INSERT ON "CatalogSupplier"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogSupplier ownership'); END;
CREATE TRIGGER "CatalogSupplier_scope_update" BEFORE UPDATE ON "CatalogSupplier"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogSupplier ownership'); END;
CREATE TRIGGER "CatalogModelSupplier_scope_insert" BEFORE INSERT ON "CatalogModelSupplier"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.modelId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogModel" WHERE id = NEW.modelId AND workspaceId = NEW.workspaceId))
  OR (NEW.supplierId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogSupplier" WHERE id = NEW.supplierId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogModelSupplier ownership'); END;
CREATE TRIGGER "CatalogModelSupplier_scope_update" BEFORE UPDATE ON "CatalogModelSupplier"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NEW.modelId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogModel" WHERE id = NEW.modelId AND workspaceId = NEW.workspaceId))
  OR (NEW.supplierId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "CatalogSupplier" WHERE id = NEW.supplierId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid CatalogModelSupplier ownership'); END;
CREATE TRIGGER "ShopProfileConfig_scope_insert" BEFORE INSERT ON "ShopProfileConfig"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ShopProfileConfig ownership'); END;
CREATE TRIGGER "ShopProfileConfig_scope_update" BEFORE UPDATE ON "ShopProfileConfig"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.profileId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "ListingProfile" WHERE id = NEW.profileId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ShopProfileConfig ownership'); END;
CREATE TRIGGER "ShopSection_scope_insert" BEFORE INSERT ON "ShopSection"
WHEN (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.sectionId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Section" WHERE id = NEW.sectionId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ShopSection ownership'); END;
CREATE TRIGGER "ShopSection_scope_update" BEFORE UPDATE ON "ShopSection"
WHEN (OLD.workspaceId <> NEW.workspaceId)
  OR (OLD.shopRecordId <> NEW.shopRecordId)
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspace WHERE id = NEW.workspaceId))
  OR (NOT EXISTS (SELECT 1 FROM AuthWorkspaceShop WHERE workspaceId = NEW.workspaceId AND id = NEW.shopRecordId))
  OR (NEW.sectionId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Section" WHERE id = NEW.sectionId AND workspaceId = NEW.workspaceId))
BEGIN SELECT RAISE(ABORT, 'Invalid ShopSection ownership'); END;
CREATE TRIGGER "ListingProfile_linked" BEFORE DELETE ON "ListingProfile" WHEN EXISTS (SELECT 1 FROM Listing WHERE profileId=OLD.id) OR EXISTS (SELECT 1 FROM GeneratedMockup WHERE profileId=OLD.id) BEGIN SELECT RAISE(ABORT, 'Remove linked listings and mockups first'); END;
CREATE TRIGGER "Sku_linked" BEFORE DELETE ON "Sku" WHEN EXISTS (SELECT 1 FROM Listing WHERE skuId=OLD.id) OR EXISTS (SELECT 1 FROM GeneratedMockup WHERE skuId=OLD.id) BEGIN SELECT RAISE(ABORT, 'Remove linked listings and mockups first'); END;
CREATE TRIGGER "Section_linked" BEFORE DELETE ON "Section" WHEN EXISTS (SELECT 1 FROM Listing WHERE sectionId=OLD.id) BEGIN SELECT RAISE(ABORT, 'Remove linked listings and mockups first'); END;
