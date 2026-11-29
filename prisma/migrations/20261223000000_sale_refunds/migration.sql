-- Satis: siparis basina iade toplami (kismi iade)
ALTER TABLE "SaleOrder" ADD COLUMN "refundCents" INTEGER NOT NULL DEFAULT 0;
