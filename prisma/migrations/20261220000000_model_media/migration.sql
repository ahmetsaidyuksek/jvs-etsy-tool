-- Model sabit gorselleri (size chart, color chart, bakim, ozel); Drive 'Katalog gorselleri' klasorunde

-- CreateTable
CREATE TABLE "ModelMedia" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "modelId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'upload',
    "chartKind" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "rank" INTEGER NOT NULL DEFAULT 0,
    "include" BOOLEAN NOT NULL DEFAULT true,
    "driveFileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ModelMedia_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "CatalogModel" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ModelMedia_driveFileId_key" ON "ModelMedia"("driveFileId");

-- CreateIndex
CREATE INDEX "ModelMedia_modelId_idx" ON "ModelMedia"("modelId");

