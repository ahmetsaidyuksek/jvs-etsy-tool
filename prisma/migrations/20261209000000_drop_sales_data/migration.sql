-- Satislar paneli kaldirildi (2026-11-29): kullanilmayan satis/stok/performans/hesap/yorum tablolari ve ayar satiri KALICI olarak silinir.
-- Once alt tablolar (yabanci anahtar sirasi).
DROP TABLE IF EXISTS "EtsyTransaction";
DROP TABLE IF EXISTS "EtsyReceipt";
DROP TABLE IF EXISTS "StockMovement";
DROP TABLE IF EXISTS "BlankStock";
DROP TABLE IF EXISTS "ProfileStockRule";
DROP TABLE IF EXISTS "BlankProduct";
DROP TABLE IF EXISTS "ListingStatSnapshot";
DROP TABLE IF EXISTS "EtsyLedgerEntry";
DROP TABLE IF EXISTS "EtsyReview";
DROP TABLE IF EXISTS "ShopStatSnapshot";
DELETE FROM "Setting" WHERE "key" IN ('ledger_type_map', 'reviews_full_sync_done');
