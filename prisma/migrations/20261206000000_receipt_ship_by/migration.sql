-- Siparisin beklenen kargo tarihi (Etsy transactions[].expected_ship_date'in en erkeni). Yalnizca ekleme.
ALTER TABLE "EtsyReceipt" ADD COLUMN "shipBy" DATETIME;
CREATE INDEX "EtsyReceipt_shipBy_idx" ON "EtsyReceipt"("shipBy");
