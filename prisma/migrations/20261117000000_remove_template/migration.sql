-- DropIndex
DROP INDEX "Template_name_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "Template";
PRAGMA foreign_keys=on;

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
    "state" TEXT NOT NULL DEFAULT 'draft',
    "syncStatus" TEXT NOT NULL DEFAULT 'local',
    "syncError" TEXT,
    "lastSyncedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Listing" ("createdAt", "currencyCode", "description", "etsyListingId", "id", "isDigital", "isSupply", "lastSyncedAt", "materials", "price", "productionPartnerIds", "quantity", "returnPolicyId", "shippingProfileId", "sku", "state", "syncError", "syncStatus", "tags", "taxonomyId", "title", "updatedAt", "whenMade", "whoMade") SELECT "createdAt", "currencyCode", "description", "etsyListingId", "id", "isDigital", "isSupply", "lastSyncedAt", "materials", "price", "productionPartnerIds", "quantity", "returnPolicyId", "shippingProfileId", "sku", "state", "syncError", "syncStatus", "tags", "taxonomyId", "title", "updatedAt", "whenMade", "whoMade" FROM "Listing";
DROP TABLE "Listing";
ALTER TABLE "new_Listing" RENAME TO "Listing";
CREATE UNIQUE INDEX "Listing_etsyListingId_key" ON "Listing"("etsyListingId");
CREATE INDEX "Listing_state_idx" ON "Listing"("state");
CREATE INDEX "Listing_syncStatus_idx" ON "Listing"("syncStatus");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

