-- DropIndex
DROP INDEX "Design_nicheId_idx";

-- DropIndex
DROP INDEX "Design_driveFileId_key";

-- DropIndex
DROP INDEX "Niche_driveFolderId_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "Design";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "Niche";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "Section" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "etsySectionId" TEXT,
    "driveFolderId" TEXT,
    "nextSkuNumber" INTEGER NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Sku" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sectionId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "inkTone" TEXT NOT NULL DEFAULT 'any',
    "driveFolderId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Sku_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SkuFile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "skuId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "driveFileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SkuFile_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "Sku" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Listing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "etsyListingId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "currencyCode" TEXT NOT NULL DEFAULT 'USD',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "sku" TEXT,
    "tags" TEXT NOT NULL DEFAULT '[]',
    "materials" TEXT NOT NULL DEFAULT '[]',
    "taxonomyId" INTEGER,
    "whoMade" TEXT NOT NULL DEFAULT 'someone_else',
    "whenMade" TEXT NOT NULL DEFAULT 'made_to_order',
    "isSupply" BOOLEAN NOT NULL DEFAULT false,
    "isDigital" BOOLEAN NOT NULL DEFAULT false,
    "productionPartnerIds" TEXT NOT NULL DEFAULT '[]',
    "shippingProfileId" TEXT,
    "returnPolicyId" TEXT,
    "readinessStateId" TEXT,
    "profileId" TEXT,
    "sectionId" TEXT,
    "skuId" TEXT,
    "state" TEXT NOT NULL DEFAULT 'draft',
    "syncStatus" TEXT NOT NULL DEFAULT 'local',
    "syncError" TEXT,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Listing_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ListingProfile" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Listing_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Listing_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "Sku" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Listing" ("createdAt", "currencyCode", "description", "etsyListingId", "id", "isDigital", "isSupply", "lastSyncedAt", "materials", "price", "productionPartnerIds", "profileId", "quantity", "readinessStateId", "returnPolicyId", "shippingProfileId", "sku", "state", "syncError", "syncStatus", "tags", "taxonomyId", "title", "updatedAt", "whenMade", "whoMade") SELECT "createdAt", "currencyCode", "description", "etsyListingId", "id", "isDigital", "isSupply", "lastSyncedAt", "materials", "price", "productionPartnerIds", "profileId", "quantity", "readinessStateId", "returnPolicyId", "shippingProfileId", "sku", "state", "syncError", "syncStatus", "tags", "taxonomyId", "title", "updatedAt", "whenMade", "whoMade" FROM "Listing";
DROP TABLE "Listing";
ALTER TABLE "new_Listing" RENAME TO "Listing";
CREATE UNIQUE INDEX "Listing_etsyListingId_key" ON "Listing"("etsyListingId");
CREATE INDEX "Listing_state_idx" ON "Listing"("state");
CREATE INDEX "Listing_syncStatus_idx" ON "Listing"("syncStatus");
CREATE INDEX "Listing_profileId_idx" ON "Listing"("profileId");
CREATE INDEX "Listing_skuId_idx" ON "Listing"("skuId");
CREATE INDEX "Listing_sectionId_idx" ON "Listing"("sectionId");
CREATE UNIQUE INDEX "Listing_skuId_profileId_key" ON "Listing"("skuId", "profileId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Section_name_key" ON "Section"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Section_code_key" ON "Section"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Section_etsySectionId_key" ON "Section"("etsySectionId");

-- CreateIndex
CREATE UNIQUE INDEX "Sku_code_key" ON "Sku"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Sku_sectionId_number_key" ON "Sku"("sectionId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "SkuFile_driveFileId_key" ON "SkuFile"("driveFileId");

-- CreateIndex
CREATE INDEX "SkuFile_skuId_idx" ON "SkuFile"("skuId");

