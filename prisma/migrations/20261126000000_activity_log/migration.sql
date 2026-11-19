-- Etkinlik gunlugu ("Gunluk"). Yalnizca ekleme; mevcut tablolara dokunulmaz.

-- CreateTable
CREATE TABLE "ActivityLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "label" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '{}',
    "level" TEXT NOT NULL DEFAULT 'info'
);

-- CreateIndex
CREATE INDEX "ActivityLog_createdAt_idx" ON "ActivityLog"("createdAt");
