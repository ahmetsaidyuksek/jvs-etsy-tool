-- Nis bulucu: arama kayitlari (Etsy acik aramasindan, salt okunur) ve takip edilen nis fikirleri (yerel).
CREATE TABLE "NicheSearch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "keyword" TEXT NOT NULL,
    "total" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "metrics" TEXT NOT NULL DEFAULT '{}',
    "top" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "NicheSearch_keyword_createdAt_idx" ON "NicheSearch"("keyword", "createdAt");
CREATE INDEX "NicheSearch_createdAt_idx" ON "NicheSearch"("createdAt");

CREATE TABLE "NicheIdea" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "keyword" TEXT NOT NULL,
    "seasonKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'idea',
    "priority" INTEGER NOT NULL DEFAULT 2,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "NicheIdea_keyword_key" ON "NicheIdea"("keyword");
CREATE INDEX "NicheIdea_seasonKey_idx" ON "NicheIdea"("seasonKey");
CREATE INDEX "NicheIdea_status_idx" ON "NicheIdea"("status");
