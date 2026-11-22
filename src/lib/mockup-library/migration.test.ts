// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/mockup-library/migration.test.ts
// Gecici SQLite: eski BlankMockup satirlari tohumlanir, 20261202000001_mockup_library migration'i uygulanir; kutuphane satirlari AYNI kimlik, renk tonlari ve baglantilar dogrulanir.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { applyMigrations, createScratchDb, listMigrations, type ScratchDb } from "../../test-support/scratch-db";

const LIB = "20261202000001_mockup_library";
let scratch: ScratchDb;

before(async () => {
  scratch = await createScratchDb({ upTo: "20261202000000_blank_mockup_garment_type" });
});
after(() => scratch.cleanup());

async function run(sql: string, args: (string | number | null)[] = []) {
  await scratch.client.execute({ sql, args });
}

test("migration: BlankMockup -> LibraryMockup (ayni id), renkler (ton profilden), baglantilar", async () => {
  assert.ok(listMigrations().includes(LIB));
  const col = (value: string, shade: string) => ({ value, shade });
  // p1: genel model (variationsJson) ; p2: eski colorOptions; p3: bozuk variationsJson
  const model = JSON.stringify({ version: 1, priceMode: null, variations: [{ name: "Size", isColor: false, values: [{ value: "S" }] }, { name: "Color", isColor: true, values: [col("Black", "dark"), col("White", "light"), col("Navy", "dark")] }], combos: [] });
  await run(`INSERT INTO "ListingProfile" ("id","name","description","price","colorOptions","variationsJson","updatedAt") VALUES ('p1','P1','d',100,'[]',?,CURRENT_TIMESTAMP)`, [model]);
  await run(`INSERT INTO "ListingProfile" ("id","name","description","price","colorOptions","updatedAt") VALUES ('p2','P2','d',100,?,CURRENT_TIMESTAMP)`, [JSON.stringify([col("black", "dark"), col("Sand", "light")])]);
  await run(`INSERT INTO "ListingProfile" ("id","name","description","price","colorOptions","variationsJson","updatedAt") VALUES ('p3','P3','d',100,?,'{bozuk',CURRENT_TIMESTAMP)`, [JSON.stringify([col("Forest", "dark")])]);
  const mk = (id: string, profileId: string, color: string, rank: number, extra = "") =>
    run(
      `INSERT INTO "BlankMockup" ("id","profileId","colorValue","viewLabel","viewNote","garmentType","genders","placements","views","rank","fileName","mimeType","sizeBytes","width","height","driveFileId","status","printAreas","createdAt","updatedAt")
       VALUES (?,?,?,'Ön','not','Hoodie','["Kadın"]','["Ön"]','["Ön"]',?,?, 'image/png',123,10,20,?, 'uploaded','[{"id":"b"}]',?,CURRENT_TIMESTAMP)`,
      [id, profileId, color, rank, `${color}${extra}.png`, `drv-${id}`, `2026-01-0${rank}T00:00:00Z`],
    );
  await mk("m1", "p1", "Black", 1);
  await mk("m2", "p1", "Navy", 2);
  await mk("m3", "p2", "black", 1); // buyuk/kucuk harf farki: ayni renk (ad ilk satirdan: Black), baglanti override "black"
  await mk("m4", "p2", "Sand", 2);
  await mk("m5", "p3", "Forest", 1); // bozuk variationsJson -> colorOptions
  await mk("m6", "p3", "Mystery", 2); // profilde yok -> light
  const before = (await scratch.client.execute(`SELECT * FROM "BlankMockup" ORDER BY id`)).rows;

  await applyMigrations(scratch.client, [LIB]);

  const colors = (await scratch.client.execute(`SELECT name, shade FROM "MockupColor" ORDER BY rank`)).rows.map((r) => [r.name, r.shade]);
  assert.deepEqual(colors, [["Black", "dark"], ["Forest", "dark"], ["Navy", "dark"], ["Sand", "light"], ["Mystery", "light"]]);

  const lib = (await scratch.client.execute(`SELECT lm.*, mc.name AS colorName FROM "LibraryMockup" lm JOIN "MockupColor" mc ON mc.id = lm.colorId ORDER BY lm.id`)).rows;
  assert.equal(lib.length, before.length);
  for (let i = 0; i < before.length; i++) {
    for (const k of ["id", "viewLabel", "viewNote", "garmentType", "genders", "placements", "views", "rank", "fileName", "mimeType", "sizeBytes", "width", "height", "driveFileId", "status", "printAreas"]) {
      assert.equal(lib[i][k], before[i][k], `${before[i].id}.${k}`);
    }
  }
  assert.equal(lib[2].colorName, "Black"); // m3 ("black") -> ayni renk satiri

  const links = (await scratch.client.execute(`SELECT libraryMockupId, profileId, colorValue, rank FROM "ProfileMockupLink" ORDER BY libraryMockupId`)).rows.map((r) => [r.libraryMockupId, r.profileId, r.colorValue, r.rank]);
  assert.deepEqual(links, [
    ["m1", "p1", null, 1],
    ["m2", "p1", null, 2],
    ["m3", "p2", "black", 1],
    ["m4", "p2", null, 2],
    ["m5", "p3", null, 1],
    ["m6", "p3", null, 2],
  ]);
  // Eski tablo bozulmadi
  assert.equal((await scratch.client.execute(`SELECT count(*) AS n FROM "BlankMockup"`)).rows[0].n, 6);
});
