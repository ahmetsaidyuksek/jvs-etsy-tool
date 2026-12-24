// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/repositories/profiles-variations.test.ts
// Migration (eski veritabanına ekleme) + veri kopyalama + profil repository'sinin genel modelle gidiş-dönüşü. Geçici SQLite; dev.db'ye/Turso'ya dokunmaz.
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before, describe } from "node:test";
import { applyMigrations, createScratchDb, listMigrations, type ScratchDb } from "../../test-support/scratch-db";
import { PRODUCTION_GROUP_PRICES, oldEffectiveCell, productionLegacy } from "../../test-support/production-profile";
import { listCells } from "@/lib/variations/combos";
import { migrateProfileVariations } from "@/lib/variations/migrate";
import { legacyToModel, rowToLegacy } from "@/lib/variations/legacy";
import type { ProfileDTO, ProfileInput } from "@/lib/profiles/types";

const MIGRATION = "20261129000000_generic_variations";
let scratch: ScratchDb;
let prisma: typeof import("@/lib/db").prisma;
let repo: typeof import("./profiles");
let oldId: string;

const dollars = (c: number | null | undefined) => (c == null ? null : c / 100);

/** DTO -> eski form girdisi (dolar): profil formunun kaydederken gönderdiği şekil. */
function legacyInput(p: ProfileDTO, over: Partial<ProfileInput> = {}): ProfileInput {
  return {
    name: p.name,
    description: p.description,
    price: p.price / 100,
    quantity: p.quantity,
    sizeName: p.sizeName,
    sizes: p.sizes.map((s) => ({ value: s.value, price: dollars(s.priceCents), cost: dollars(s.costCents) })),
    colorName: p.colorName,
    colors: p.colors.map((c) => ({ value: c.value, shade: c.shade, price: dollars(c.priceCents), cost: dollars(c.costCents) })),
    cells: p.cellOverrides.map((c) => ({ size: c.size, color: c.color, price: dollars(c.priceCents), cost: dollars(c.costCents), ...(c.enabled === false ? { enabled: false } : {}) })),
    priceVaryOn: p.priceVaryOn,
    baseCost: dollars(p.baseCostCents),
    ...over,
  } as ProfileInput;
}

before(async () => {
  // 1) migration ÖNCESİ şema + üretim biçimli veri (yalnızca eski sütunlar)
  scratch = await createScratchDb({ upTo: "20261128000000_sales_receipts" });
  const legacy = productionLegacy("both");
  await scratch.client.execute({
    sql: `INSERT INTO "ListingProfile" (id, name, description, price, quantity, sizeName, sizeOptions, colorName, colorOptions, cellOverrides, priceVaryOn, sizeGroupPrices, baseCostCents, updatedAt)
          VALUES (?, ?, 'd', 2499, 999, 'Size', ?, 'Color', ?, ?, 'both', ?, 900, CURRENT_TIMESTAMP)`,
    args: ["old1", "Comfort Colors 1717", JSON.stringify(legacy.sizes), JSON.stringify(legacy.colors), JSON.stringify(legacy.cellOverrides), JSON.stringify(PRODUCTION_GROUP_PRICES)],
  });
  await scratch.client.execute({
    sql: `INSERT INTO "ListingProfile" (id, name, description, price, updatedAt) VALUES ('old2', 'Bos profil', 'd', 2000, CURRENT_TIMESTAMP)`,
    args: [],
  });
  oldId = "old1";
  // 2) migration'ı uygula (yalnızca ekleme)
  assert.ok(listMigrations().includes(MIGRATION));
  await applyMigrations(scratch.client, [MIGRATION]);
  await applyMigrations(scratch.client, listMigrations().filter(name => name > MIGRATION));
  process.env.DATABASE_URL = scratch.url;
  // Both fixtures represent the known original shop. Assign it explicitly
  // after the migration, which leaves unidentified templates for review.
  await seedBusinessScope();
  await scratch.client.execute({
    sql: `UPDATE "ListingProfile" SET "homeShopId" = ? WHERE id IN ('old1','old2')`,
    args: ["scratch-shop"],
  });
  ({ prisma } = await import("@/lib/db"));
  repo = await import("./profiles");
});

after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

describe("migration + veri kopyalama", () => {
  test("migration yalnızca ekler: eski satır ve sütunlar aynen durur, variationsJson boş", async () => {
    const r = await scratch.client.execute(`SELECT variationsJson, sizeOptions, cellOverrides, priceVaryOn FROM "ListingProfile" WHERE id='old1'`);
    assert.equal(r.rows[0].variationsJson, null);
    assert.equal(r.rows[0].priceVaryOn, "both");
    assert.equal(JSON.parse(String(r.rows[0].cellOverrides)).filter((c: { enabled?: boolean }) => c.enabled === false).length, 174);
  });

  test("kopyalamadan ÖNCE de (okuma yedeği) DTO eski sütunlardan aynı sonucu verir", async () => {
    const dto = (await repo.getProfile(oldId))!;
    assert.equal(dto.variationModel.priceMode, "all");
    const legacy = productionLegacy("both");
    const model = dto.variationModel;
    for (const s of legacy.sizes)
      for (const c of legacy.colors) {
        // referans: grup ozelligi kaldirilmadan onceki cozum (grup fiyatlari sizeGroupPrices sutunundaydi)
        const a = oldEffectiveCell(legacy, PRODUCTION_GROUP_PRICES, { priceCents: 2499, costCents: 900 }, s.value, c.value);
        const b = listCells(model, { priceCents: 2499, costCents: 900 }).find((x) => x.keys[0] === s.value && x.keys[1] === c.value)!;
        assert.equal(a.priceCents, b.priceCents);
        assert.equal(a.enabled, b.enabled);
      }
  });

  test("kopyalama: deneme (dry) yazmaz; gerçek çalıştırma yazar; ikinci çalıştırma atlar (idempotent); eski sütunlar değişmez", async () => {
    const before = await scratch.client.execute(`SELECT sizeOptions, colorOptions, cellOverrides, priceVaryOn, sizeGroupPrices FROM "ListingProfile" WHERE id='old1'`);
    const dry = await migrateProfileVariations(scratch.client, { dry: true });
    assert.equal(dry.written.length, 2);
    assert.equal((await scratch.client.execute(`SELECT variationsJson FROM "ListingProfile" WHERE id='old1'`)).rows[0].variationsJson, null);
    const real = await migrateProfileVariations(scratch.client);
    assert.equal(real.mismatched.length, 0);
    const prod = real.written.find((w) => w.name === "Comfort Colors 1717")!;
    assert.deepEqual([prod.variations, prod.combos, prod.mode], [2, 400, "all"]);
    const again = await migrateProfileVariations(scratch.client);
    assert.equal(again.written.length, 0);
    assert.equal(again.skipped.length, 2);
    const after = await scratch.client.execute(`SELECT sizeOptions, colorOptions, cellOverrides, priceVaryOn, sizeGroupPrices, variationsJson FROM "ListingProfile" WHERE id='old1'`);
    for (const k of ["sizeOptions", "colorOptions", "cellOverrides", "priceVaryOn", "sizeGroupPrices"]) assert.equal(after.rows[0][k], before.rows[0][k], k);
    // yazılan model, eski sütunlardan türetilenle aynı
    const row = (await scratch.client.execute(`SELECT * FROM "ListingProfile" WHERE id='old1'`)).rows[0] as unknown as Parameters<typeof rowToLegacy>[0] & { variationsJson: string };
    assert.deepEqual(JSON.parse(row.variationsJson).priceMode, "all");
    assert.deepEqual((await repo.getProfile(oldId))!.variationModel, legacyToModel(rowToLegacy(row)));
  });
});

describe("repository gidiş-dönüşü (eski 2 varyasyonlu form ↔ genel model)", () => {
  test("eski formdan kaydet: grup fiyatları bedenlere işlenir (sizeGroupPrices sütunu boşalır), diğer eski sütunlar BİREBİR aynı, DTO aynı", async () => {
    const dto = (await repo.getProfile(oldId))!;
    const before = await scratch.client.execute(`SELECT sizeOptions, colorOptions, cellOverrides, priceVaryOn, sizeGroupPrices FROM "ListingProfile" WHERE id='old1'`);
    const saved = (await repo.updateProfile(oldId, legacyInput(dto)))!;
    const after = await scratch.client.execute(`SELECT sizeOptions, colorOptions, cellOverrides, priceVaryOn, sizeGroupPrices FROM "ListingProfile" WHERE id='old1'`);
    for (const k of ["colorOptions", "cellOverrides", "priceVaryOn"]) {
      const parse = (x: unknown) => (k === "priceVaryOn" ? x : JSON.parse(String(x)));
      assert.deepEqual(parse(after.rows[0][k]), parse(before.rows[0][k]), k);
    }
    assert.equal(after.rows[0].sizeGroupPrices, "[]");
    assert.deepEqual(JSON.parse(String(after.rows[0].sizeOptions)), dto.sizes);
    assert.deepEqual({ ...saved, updatedAt: null }, { ...dto, updatedAt: null });
  });

  test("kip verilmezse (undefined) mevcut kip korunur; grup fiyatları bedenlerde kalır (ice aktarma davranışı)", async () => {
    const dto = (await repo.getProfile(oldId))!;
    const input = legacyInput(dto);
    delete (input as { priceVaryOn?: unknown }).priceVaryOn;
    const saved = (await repo.updateProfile(oldId, input))!;
    assert.equal(saved.priceVaryOn, "both");
    assert.equal(saved.sizes[0].priceCents, 2499); // "Short Sleeve / XS": grup fiyati
    assert.equal(saved.variationModel.variations[0].values[0].priceCents, 2499);
  });

  test("genel girdiyle 3 varyasyonlu profil oluştur; DTO modeli korur; eski form düzenlemesi reddedilir", async () => {
    const created = await repo.createProfile({
      name: "Üç varyasyon",
      description: "d",
      price: 20,
      variations: {
        variations: [
          { name: "Size", values: [{ value: "S" }, { value: "M", price: 25 }] },
          { name: "Color", isColor: true, values: [{ value: "Black", shade: "dark" }, { value: "White", shade: "light" }] },
          { name: "Style", values: [{ value: "Plain" }, { value: "Fancy" }] },
        ],
        priceMode: "variation:0",
        combos: [{ keys: ["M", "White", "Fancy"], enabled: false }],
      },
    } as ProfileInput);
    assert.equal(created.variationModel.variations.length, 3);
    assert.equal(created.variationModel.priceMode, "variation:0");
    assert.equal(created.sizes.length, 2); // eski görünüm: 1. varyasyon beden
    assert.equal(created.colors.length, 2);
    assert.equal(created.priceVaryOn, "size");
    const reloaded = (await repo.getProfile(created.id))!;
    assert.deepEqual(reloaded.variationModel, created.variationModel);
    await assert.rejects(repo.updateProfile(created.id, legacyInput(reloaded)), /three variations/);
    // genel girdiyle güncelleme çalışır
    const upd = (await repo.updateProfile(created.id, { name: "Üç varyasyon", description: "d", price: 20, variations: { variations: [{ name: "Size", values: [{ value: "S" }] }], priceMode: "none" } } as ProfileInput))!;
    assert.equal(upd.variationModel.variations.length, 1);
  });

  test("ice aktarma (upsert) eski sütun şekliyle genel modele döner", async () => {
    const res = await repo.upsertProfilesByName([
      {
        name: "İçe aktarılan",
        description: "d",
        price: 20,
        sizes: [{ value: "A / S", price: 21 }, { value: "A / M", price: 22 }],
        colors: [{ value: "Black", shade: "dark" }],
        cells: [{ size: "A / S", color: "Black", enabled: false }, { size: "A / M", color: "Black", price: 23 }],
        priceVaryOn: "both",
      } as ProfileInput,
    ]);
    assert.deepEqual(res, { created: 1, updated: 0 });
    const p = (await prisma.listingProfile.findFirst({ where: { workspaceId: "owner", name: "İçe aktarılan" } }))!;
    assert.ok(p.variationsJson);
    const dto = (await repo.getProfile(p.id))!;
    assert.equal(dto.variationModel.priceMode, "all");
    assert.equal(dto.cellOverrides.length, 2);
    assert.equal(dto.sizes[0].priceCents, 2100);
  });
});
