-- Mevcut veri tasinir: her SKU icin 1. tasarim olusur (on/arka/kol dosyalari ona baglanir);
-- eski "other" rolundeki her dosya ayri bir tasarim (2, 3, ...) ve o tasarimin on dosyasi olur.
-- Dosya adlari yeni duzene gecer: "<SKU> - <no>[ - arka| - kol].<uzanti>". Drive'daki adlar
-- uygulamadaki "Drive adlarini esitle" ile guncellenir.
-- CreateTable
CREATE TABLE "SkuDesign" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "skuId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "inkTone" TEXT NOT NULL DEFAULT 'any',
    "originalName" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SkuDesign_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "Sku" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Veri tasima: SKU basina 1. tasarim
INSERT INTO "SkuDesign" ("id", "skuId", "number", "inkTone", "originalName", "createdAt", "updatedAt")
SELECT 'mig1_' || "id", "id", 1, "inkTone", NULL, "createdAt", "updatedAt" FROM "Sku";

-- Veri tasima: eski "other" dosyalari -> ek tasarimlar (2, 3, ...)
INSERT INTO "SkuDesign" ("id", "skuId", "number", "inkTone", "originalName", "createdAt", "updatedAt")
SELECT 'migo_' || f."id", f."skuId",
       1 + (SELECT COUNT(*) FROM "SkuFile" f2 WHERE f2."skuId" = f."skuId" AND f2."role" = 'other' AND f2."id" <= f."id"),
       s."inkTone", NULL, f."createdAt", f."updatedAt"
FROM "SkuFile" f JOIN "Sku" s ON s."id" = f."skuId"
WHERE f."role" = 'other';

-- Uygulamada gorunen ad artik SKU kodu
UPDATE "Sku" SET "displayName" = "code";

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SkuFile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "skuId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "driveFileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SkuFile_skuId_fkey" FOREIGN KEY ("skuId") REFERENCES "Sku" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SkuFile_designId_fkey" FOREIGN KEY ("designId") REFERENCES "SkuDesign" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_SkuFile" ("createdAt", "driveFileId", "fileName", "originalName", "id", "mimeType", "role", "sizeBytes", "skuId", "designId", "status", "updatedAt")
SELECT f."createdAt", f."driveFileId",
       s."code" || ' - ' || d."number"
         || CASE f."role" WHEN 'back' THEN ' - arka' WHEN 'sleeve' THEN ' - kol' ELSE '' END
         || CASE f."mimeType" WHEN 'image/png' THEN '.png' WHEN 'image/webp' THEN '.webp' ELSE '.jpg' END,
       f."fileName", f."id", f."mimeType",
       CASE WHEN f."role" = 'other' THEN 'front' ELSE f."role" END,
       f."sizeBytes", f."skuId", d."id", f."status", f."updatedAt"
FROM "SkuFile" f
JOIN "Sku" s ON s."id" = f."skuId"
JOIN "SkuDesign" d ON d."id" = CASE WHEN f."role" = 'other' THEN 'migo_' || f."id" ELSE 'mig1_' || f."skuId" END;
DROP TABLE "SkuFile";
ALTER TABLE "new_SkuFile" RENAME TO "SkuFile";
CREATE UNIQUE INDEX "SkuFile_driveFileId_key" ON "SkuFile"("driveFileId");
CREATE INDEX "SkuFile_skuId_idx" ON "SkuFile"("skuId");
CREATE UNIQUE INDEX "SkuFile_designId_role_key" ON "SkuFile"("designId", "role");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "SkuDesign_skuId_number_key" ON "SkuDesign"("skuId", "number");

