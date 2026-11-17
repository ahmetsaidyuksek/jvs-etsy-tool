-- CreateTable
CREATE TABLE "ListingProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "titleSuffix" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 999,
    "sizeName" TEXT NOT NULL DEFAULT 'Size',
    "sizeOptions" TEXT NOT NULL DEFAULT '[]',
    "colorName" TEXT NOT NULL DEFAULT 'Color',
    "colorOptions" TEXT NOT NULL DEFAULT '[]',
    "taxonomyId" INTEGER,
    "shippingProfileId" TEXT,
    "returnPolicyId" TEXT,
    "readinessStateId" TEXT,
    "productionPartnerIds" TEXT NOT NULL DEFAULT '[]',
    "materials" TEXT NOT NULL DEFAULT '[]',
    "whoMade" TEXT NOT NULL DEFAULT 'i_did',
    "whenMade" TEXT NOT NULL DEFAULT 'made_to_order',
    "isDigital" BOOLEAN NOT NULL DEFAULT false,
    "baseCostCents" INTEGER,
    "buyerShippingCents" INTEGER,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Niche" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "driveFolderId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Design" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nicheId" TEXT NOT NULL,
    "driveFileId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "driveModifiedAt" DATETIME,
    "inkTone" TEXT NOT NULL DEFAULT 'any',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Design_nicheId_fkey" FOREIGN KEY ("nicheId") REFERENCES "Niche" ("id") ON DELETE CASCADE ON UPDATE CASCADE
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
    "nicheId" TEXT,
    "designId" TEXT,
    "state" TEXT NOT NULL DEFAULT 'draft',
    "syncStatus" TEXT NOT NULL DEFAULT 'local',
    "syncError" TEXT,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Listing_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ListingProfile" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Listing_nicheId_fkey" FOREIGN KEY ("nicheId") REFERENCES "Niche" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Listing_designId_fkey" FOREIGN KEY ("designId") REFERENCES "Design" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Listing" ("createdAt", "currencyCode", "description", "etsyListingId", "id", "isDigital", "isSupply", "lastSyncedAt", "materials", "price", "productionPartnerIds", "quantity", "returnPolicyId", "shippingProfileId", "sku", "state", "syncError", "syncStatus", "tags", "taxonomyId", "title", "updatedAt", "whenMade", "whoMade") SELECT "createdAt", "currencyCode", "description", "etsyListingId", "id", "isDigital", "isSupply", "lastSyncedAt", "materials", "price", "productionPartnerIds", "quantity", "returnPolicyId", "shippingProfileId", "sku", "state", "syncError", "syncStatus", "tags", "taxonomyId", "title", "updatedAt", "whenMade", "whoMade" FROM "Listing";
DROP TABLE "Listing";
ALTER TABLE "new_Listing" RENAME TO "Listing";
CREATE UNIQUE INDEX "Listing_etsyListingId_key" ON "Listing"("etsyListingId");
CREATE INDEX "Listing_state_idx" ON "Listing"("state");
CREATE INDEX "Listing_syncStatus_idx" ON "Listing"("syncStatus");
CREATE INDEX "Listing_profileId_idx" ON "Listing"("profileId");
CREATE INDEX "Listing_designId_idx" ON "Listing"("designId");
CREATE UNIQUE INDEX "Listing_designId_profileId_key" ON "Listing"("designId", "profileId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "ListingProfile_name_key" ON "ListingProfile"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Niche_driveFolderId_key" ON "Niche"("driveFolderId");

-- CreateIndex
CREATE UNIQUE INDEX "Design_driveFileId_key" ON "Design"("driveFileId");

-- CreateIndex
CREATE INDEX "Design_nicheId_idx" ON "Design"("nicheId");
