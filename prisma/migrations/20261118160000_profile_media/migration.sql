-- Profil medyasi: sabit fotograf/video ve baski alanli bos mockuplar.
-- Mevcut satirlar korunur: yalnizca yeni tablolar olusturulur ve ListingProfile'a nullable/varsayilanli sutunlar eklenir.

ALTER TABLE "ListingProfile" ADD COLUMN "driveFolderId" TEXT;
ALTER TABLE "ListingProfile" ADD COLUMN "fixedPhotosPosition" TEXT NOT NULL DEFAULT 'after';

CREATE TABLE "ProfileMedia" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationSec" REAL,
    "rank" INTEGER NOT NULL,
    "driveFileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProfileMedia_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ListingProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "BlankMockup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "colorValue" TEXT NOT NULL,
    "viewLabel" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "driveFileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "printAreas" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BlankMockup_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ListingProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ProfileMedia_driveFileId_key" ON "ProfileMedia"("driveFileId");
CREATE INDEX "ProfileMedia_profileId_idx" ON "ProfileMedia"("profileId");
CREATE UNIQUE INDEX "BlankMockup_driveFileId_key" ON "BlankMockup"("driveFileId");
CREATE INDEX "BlankMockup_profileId_idx" ON "BlankMockup"("profileId");
