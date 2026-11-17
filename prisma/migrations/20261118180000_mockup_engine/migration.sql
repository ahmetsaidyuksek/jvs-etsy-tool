-- Mockup motoru: ilan gorselleri Drive'a baglanabilir, ilan videosu, uretilen mockup takibi.
-- Mevcut satirlar korunur: yalnizca nullable/varsayilanli sutunlar ve yeni tablo eklenir.

ALTER TABLE "ListingImage" ADD COLUMN "driveFileId" TEXT;
ALTER TABLE "ListingImage" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'url';
CREATE INDEX "ListingImage_driveFileId_idx" ON "ListingImage"("driveFileId");

ALTER TABLE "Listing" ADD COLUMN "videoDriveFileId" TEXT;

CREATE TABLE "GeneratedMockup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "skuId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "designNumber" INTEGER NOT NULL,
    "blankMockupId" TEXT NOT NULL,
    "driveFileId" TEXT,
    "fileName" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "selected" BOOLEAN NOT NULL DEFAULT true,
    "rank" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GeneratedMockup_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "Sku" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GeneratedMockup_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ListingProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GeneratedMockup_driveFileId_key" ON "GeneratedMockup"("driveFileId");
CREATE INDEX "GeneratedMockup_skuId_profileId_idx" ON "GeneratedMockup"("skuId", "profileId");
CREATE INDEX "GeneratedMockup_runId_idx" ON "GeneratedMockup"("runId");
