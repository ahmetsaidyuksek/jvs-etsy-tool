-- Kisisellestirme sablonlari (duzenlenebilir yazi katmanlari) ve kullanici fontlari
CREATE TABLE "DesignTemplate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "promptId" TEXT,
    "specId" TEXT,
    "width" INTEGER NOT NULL DEFAULT 4500,
    "height" INTEGER NOT NULL DEFAULT 5400,
    "images" TEXT NOT NULL DEFAULT '{}',
    "layers" TEXT NOT NULL DEFAULT '[]',
    "fields" TEXT NOT NULL DEFAULT '[]',
    "samples" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "DesignTemplate_promptId_idx" ON "DesignTemplate"("promptId");

CREATE TABLE "CustomFont" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "driveFileId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "CustomFont_family_key" ON "CustomFont"("family");
