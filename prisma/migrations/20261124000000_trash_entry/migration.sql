-- Uygulama cop kutusu ("Silinenler"). Yalnizca ekleme; mevcut tablolara dokunulmaz.

-- CreateTable
CREATE TABLE "TrashEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '{}',
    "snapshot" TEXT NOT NULL,
    "driveFileIds" TEXT NOT NULL DEFAULT '[]',
    "driveFolderIds" TEXT NOT NULL DEFAULT '[]',
    "etsyDraftsDeleted" TEXT NOT NULL DEFAULT '[]',
    "deletedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "TrashEntry_expiresAt_idx" ON "TrashEntry"("expiresAt");

-- CreateIndex
CREATE INDEX "TrashEntry_deletedAt_idx" ON "TrashEntry"("deletedAt");
