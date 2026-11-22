-- Bos mockup KUTUPHANESI (global). Yalnizca ekleme: yeni tablolar + INSERT...SELECT veri kopyasi; BlankMockup tablosuna DOKUNULMAZ
-- (kopyadan sonra kullanilmaz, geri donus icin saklanir). Mevcut kimlikler korunur (GeneratedMockup.blankMockupId gecerli kalir).
--  1) MockupColor: BlankMockup.colorValue'larin benzersiz (buyuk/kucuk harf duyarsiz) kumesi. Ton (shade) = mockup'in sahibi profilin
--     renk degerinin tonu (variationsJson renk varyasyonu, yoksa eski colorOptions); bulunamazsa 'light'.
--  2) LibraryMockup: tum BlankMockup satirlari, AYNI id, colorId = rengin kimligi.
--  3) ProfileMockupLink: her mockup, ilk sahibi profile baglanir (colorValue = yalnizca mockup rengi adindan farkliysa orijinal deger).
-- Migration bir kez calisir; INSERT'ler OR IGNORE ile guvenlidir.

CREATE TABLE "MockupColor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "shade" TEXT NOT NULL DEFAULT 'light',
    "rank" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "LibraryMockup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "colorId" TEXT NOT NULL,
    "viewLabel" TEXT NOT NULL DEFAULT '',
    "viewNote" TEXT NOT NULL DEFAULT '',
    "garmentType" TEXT NOT NULL DEFAULT '',
    "genders" TEXT NOT NULL DEFAULT '[]',
    "placements" TEXT NOT NULL DEFAULT '[]',
    "views" TEXT NOT NULL DEFAULT '[]',
    "rank" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "driveFileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "printAreas" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LibraryMockup_colorId_fkey" FOREIGN KEY ("colorId") REFERENCES "MockupColor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ProfileMockupLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "libraryMockupId" TEXT NOT NULL,
    "colorValue" TEXT,
    "rank" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProfileMockupLink_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ListingProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProfileMockupLink_libraryMockupId_fkey" FOREIGN KEY ("libraryMockupId") REFERENCES "LibraryMockup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MockupColor_name_key" ON "MockupColor"("name");
CREATE UNIQUE INDEX "LibraryMockup_driveFileId_key" ON "LibraryMockup"("driveFileId");
CREATE INDEX "LibraryMockup_colorId_idx" ON "LibraryMockup"("colorId");
CREATE UNIQUE INDEX "ProfileMockupLink_profileId_libraryMockupId_key" ON "ProfileMockupLink"("profileId", "libraryMockupId");
CREATE INDEX "ProfileMockupLink_libraryMockupId_idx" ON "ProfileMockupLink"("libraryMockupId");

-- 1) Renkler (benzersiz, buyuk/kucuk harf duyarsiz; ad ve ton en iyi (tonu cozulen, en eski) satirdan)
INSERT OR IGNORE INTO "MockupColor" ("id", "name", "shade", "rank", "createdAt")
SELECT 'mc_' || lower(hex(randomblob(10))), name, shade, ROW_NUMBER() OVER (ORDER BY firstAt, firstId), CURRENT_TIMESTAMP
FROM (
  SELECT
    r."colorValue" AS name,
    CASE WHEN r.shadeRaw = 'dark' THEN 'dark' ELSE 'light' END AS shade,
    r."createdAt" AS firstAt,
    r."id" AS firstId,
    ROW_NUMBER() OVER (PARTITION BY lower(trim(r."colorValue")) ORDER BY (r.shadeRaw IS NULL), r."createdAt", r."id") AS rn
  FROM (
    SELECT
      b."id", b."colorValue", b."createdAt",
      COALESCE(
        (SELECT json_extract(vv.value, '$.shade')
           FROM json_each(CASE WHEN lp."variationsJson" IS NOT NULL AND json_valid(lp."variationsJson") THEN lp."variationsJson" ELSE '{}' END, '$.variations') v,
                json_each(v.value, '$.values') vv
          WHERE json_extract(v.value, '$.isColor') = 1 AND json_extract(vv.value, '$.value') = b."colorValue"
          LIMIT 1),
        (SELECT json_extract(c.value, '$.shade')
           FROM json_each(CASE WHEN json_valid(lp."colorOptions") THEN lp."colorOptions" ELSE '[]' END) c
          WHERE json_extract(c.value, '$.value') = b."colorValue"
          LIMIT 1)
      ) AS shadeRaw
    FROM "BlankMockup" b
    JOIN "ListingProfile" lp ON lp."id" = b."profileId"
  ) r
)
WHERE rn = 1;

-- 2) Mockup'lar: ayni kimlikler
INSERT OR IGNORE INTO "LibraryMockup" ("id", "colorId", "viewLabel", "viewNote", "garmentType", "genders", "placements", "views", "rank", "fileName", "originalName", "mimeType", "sizeBytes", "width", "height", "driveFileId", "status", "printAreas", "createdAt", "updatedAt")
SELECT b."id",
       (SELECT mc."id" FROM "MockupColor" mc WHERE lower(trim(mc."name")) = lower(trim(b."colorValue")) LIMIT 1),
       b."viewLabel", b."viewNote", b."garmentType", b."genders", b."placements", b."views", b."rank", b."fileName", b."originalName", b."mimeType", b."sizeBytes", b."width", b."height", b."driveFileId", b."status", b."printAreas", b."createdAt", b."updatedAt"
FROM "BlankMockup" b;

-- 3) Profil baglantilari (colorValue: yalnizca mockup rengi adindan farkliysa)
INSERT OR IGNORE INTO "ProfileMockupLink" ("id", "profileId", "libraryMockupId", "colorValue", "rank", "createdAt")
SELECT 'pml_' || b."id", b."profileId", b."id",
       CASE WHEN b."colorValue" = (SELECT mc."name" FROM "MockupColor" mc WHERE mc."id" = lm."colorId") THEN NULL ELSE b."colorValue" END,
       b."rank", CURRENT_TIMESTAMP
FROM "BlankMockup" b
JOIN "LibraryMockup" lm ON lm."id" = b."id";
