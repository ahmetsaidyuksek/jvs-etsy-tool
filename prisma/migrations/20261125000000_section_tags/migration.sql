-- Bolum etiket kutuphanesi: JSON dizi (en fazla 13 etiket). Yalnizca ekleme; mevcut satirlar '[]' alir.

-- AlterTable
ALTER TABLE "Section" ADD COLUMN "tags" TEXT NOT NULL DEFAULT '[]';
