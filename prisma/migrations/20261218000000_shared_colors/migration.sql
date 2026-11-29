-- Ortak renk listesi: model renkleri ana renk listesine (MockupColor) baglanir; model basina ayri renk tablosu (CatalogColor, bos) kaldirildi
-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "CatalogColor";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "CatalogModelColor" (
    "modelId" TEXT NOT NULL,
    "colorId" TEXT NOT NULL,
    "rank" INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY ("modelId", "colorId"),
    CONSTRAINT "CatalogModelColor_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "CatalogModel" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CatalogModelColor_colorId_fkey" FOREIGN KEY ("colorId") REFERENCES "MockupColor" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CatalogModelColor_colorId_idx" ON "CatalogModelColor"("colorId");

