-- Etsy when_made listesi guncellendi: "2000_2009" ve "before_2000" kaldirildi.
-- Veri duzeltmesi (yalnizca UPDATE; satir silinmez, sema degismez). Eslesme:
--   2000_2009   -> 2000_2006  (en yakin yeni aralik; 2007-2009 yillari artik "2007_2009")
--   before_2000 -> 1990s      (2000 oncesi icin Etsy'nin kalan en yakin degeri)
-- Bu degerlerde satir yoksa hicbir etkisi olmaz (no-op).

UPDATE "Listing" SET "whenMade" = '2000_2006' WHERE "whenMade" = '2000_2009';
UPDATE "Listing" SET "whenMade" = '1990s' WHERE "whenMade" = 'before_2000';

UPDATE "ListingProfile" SET "whenMade" = '2000_2006' WHERE "whenMade" = '2000_2009';
UPDATE "ListingProfile" SET "whenMade" = '1990s' WHERE "whenMade" = 'before_2000';

-- Ayarlar'daki varsayilan "ne zaman yapildi" degeri
UPDATE "Setting" SET "value" = '2000_2006' WHERE "key" = 'default_when_made' AND "value" = '2000_2009';
UPDATE "Setting" SET "value" = '1990s' WHERE "key" = 'default_when_made' AND "value" = 'before_2000';
