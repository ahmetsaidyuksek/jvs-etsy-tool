// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/test-support/migration-backfill.test.ts
//
// 20261119000000_import_origin migration'ının doldurma (backfill) mantığı: önceki şema + örnek satırlar,
// ardından migration uygulanır. Geçici veritabanı; gerçek dev.db/Turso'ya dokunmaz.
import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { applyMigrations, createScratchDb, listMigrations, scratchDbUrl } from "./scratch-db";

test("scratch DB URL encodes reserved path characters", () => {
  const url = scratchDbUrl(["folder #100%", "scratch.db"].join(path.sep));
  assert.equal(url, "file:folder%20%23100%25/scratch.db");
  assert.equal(decodeURIComponent(url.slice(5)), "folder #100%/scratch.db");
});

const NAME = "20261119000000_import_origin";

test("migration: etsyListingId/etsySectionId dolu satırlar imported, boşlar app olur", async () => {
  const all = listMigrations();
  assert.ok(all.includes(NAME), "migration klasörü var");
  const db = await createScratchDb({ upTo: all[all.indexOf(NAME) - 1] });
  try {
    await db.client.execute(
      `insert into Listing (id, etsyListingId, title, description, price, updatedAt) values
       ('l1','111','imp1','d',100,0),('l2','222','imp2','d',100,0),('l3',null,'app1','d',100,0)`,
    );
    await db.client.execute(
      `insert into Section (id, name, code, etsySectionId, updatedAt) values
       ('s1','Imp A','IMA','901',0),('s2','Imp B','IMB','902',0),('s3','App C','APC',null,0)`,
    );

    await applyMigrations(db.client, [NAME]);

    const count = async (table: string, origin: string) =>
      Number((await db.client.execute({ sql: `select count(*) c from ${table} where origin = ?`, args: [origin] })).rows[0].c);
    assert.equal(await count("Listing", "imported"), 2);
    assert.equal(await count("Listing", "app"), 1);
    assert.equal(await count("Section", "imported"), 2);
    assert.equal(await count("Section", "app"), 1);

    const l3 = (await db.client.execute("select origin, etsyListingId, etsyCreatedAt from Listing where id = 'l3'")).rows[0];
    assert.equal(l3.origin, "app");
    assert.equal(l3.etsyCreatedAt, null);
    // içe aktarılan satırlarda etsyCreatedAt boş kalır: Etsy'de uygulama oluşturmadı
    const created = Number((await db.client.execute("select count(*) c from Listing where etsyCreatedAt is not null")).rows[0].c);
    assert.equal(created, 0);
    const sCreated = Number((await db.client.execute("select count(*) c from Section where etsyCreatedAt is not null")).rows[0].c);
    assert.equal(sCreated, 0);

    // yeni satırların varsayılanı app
    await db.client.execute("insert into Listing (id, title, description, price, updatedAt) values ('l4','n','d',1,0)");
    assert.equal((await db.client.execute("select origin from Listing where id='l4'")).rows[0].origin, "app");
  } finally {
    db.cleanup();
  }
});
