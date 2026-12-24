-- Add flexible product definitions and independent supplier directory.
ALTER TABLE "CatalogModel" ADD COLUMN "productSpec" TEXT;
CREATE TABLE "CatalogSupplier" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "name" TEXT NOT NULL,
 "normalizedName" TEXT NOT NULL,
 "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "CatalogSupplier_normalizedName_key" ON "CatalogSupplier"("normalizedName");
CREATE TABLE "CatalogModelSupplier" (
 "modelId" TEXT NOT NULL,
 "supplierId" TEXT NOT NULL,
 PRIMARY KEY ("modelId","supplierId"),
 CONSTRAINT "CatalogModelSupplier_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "CatalogModel"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "CatalogModelSupplier_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "CatalogSupplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "CatalogModelSupplier_supplierId_idx" ON "CatalogModelSupplier"("supplierId");
