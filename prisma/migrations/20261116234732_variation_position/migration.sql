-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ListingVariation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listingId" TEXT NOT NULL,
    "propertyName" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "price" INTEGER,
    "quantity" INTEGER,
    "sku" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ListingVariation_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ListingVariation" ("id", "isEnabled", "listingId", "price", "propertyName", "quantity", "sku", "value") SELECT "id", "isEnabled", "listingId", "price", "propertyName", "quantity", "sku", "value" FROM "ListingVariation";
DROP TABLE "ListingVariation";
ALTER TABLE "new_ListingVariation" RENAME TO "ListingVariation";
CREATE INDEX "ListingVariation_listingId_idx" ON "ListingVariation"("listingId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
