// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/brand-catalog/service.test.ts
// Gecici SQLite; Drive ve Etsy'ye hic cikilmaz.
import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import { findStyle } from "./catalog";

type Db = typeof import("@/lib/db").prisma;
type Svc = typeof import("./service");
let scratch: ScratchDb;
let prisma: Db;
let svc: Svc;
let lib: typeof import("@/lib/mockup-library/service");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  ({ prisma } = await import("@/lib/db"));
  svc = await import("./service");
  lib = await import("@/lib/mockup-library/service");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});
beforeEach(async () => {
  for (const t of ["ProfileStockRule", "BlankStock", "BlankProduct", "LibraryMockup", "MockupColor", "ListingProfile", "Setting"]) await scratch.client.execute(`DELETE FROM "${t}"`);
});

const style = findStyle("cc-1717")!;
const names = (n: number) => style.colors.slice(0, n).map((c) => c.name);

describe("bos mockup renkleri", () => {
  test("eksikler katalog tonuyla eklenir, var olan adlar (buyuk/kucuk harf duyarsiz) atlanir ve tonu degismez", async () => {
    const existing = style.colors.find((c) => c.shade === "light")!;
    await lib.createColor(existing.name.toUpperCase(), "dark"); // kullanicinin tonu: dark
    const pick = [existing.name, ...style.colors.filter((c) => c.name !== existing.name).slice(0, 2).map((c) => c.name)];
    const r = await svc.addStyleColorsToLibrary("cc-1717", pick);
    assert.equal(r.added.length, 2);
    assert.equal(r.skipped.length, 1);
    const rows = await prisma.mockupColor.findMany();
    assert.equal(rows.length, 3);
    assert.equal(rows.find((c) => c.name.toLowerCase() === existing.name.toLowerCase())!.shade, "dark");
    // tekrar: hepsi atlanir
    const again = await svc.addStyleColorsToLibrary("cc-1717", pick);
    assert.equal(again.added.length, 0);
    assert.equal(again.skipped.length, 3);
  });

  test("renk secilmediyse / bilinmeyen model hata (anahtarli)", async () => {
    await assert.rejects(svc.addStyleColorsToLibrary("cc-1717", []), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.pickColors");
    await assert.rejects(svc.addStyleColorsToLibrary("yok", ["Black"]), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.unknownStyle");
  });

  test("renk sirasi kipi (A-Z) uygulanir", async () => {
    await lib.setColorSort("alpha");
    await svc.addStyleColorsToLibrary("cc-1717", names(5));
    const rows = await prisma.mockupColor.findMany({ orderBy: { rank: "asc" } });
    const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name, "tr"));
    assert.deepEqual(rows.map((r) => r.name), sorted.map((r) => r.name));
  });
});

describe("stoga bos urun", () => {
  test("urun yoksa olusturulur; renk x beden satirlari 0 adetle eklenir; tekrar eklemez", async () => {
    const r = await svc.addStyleToStock("cc-1717", names(2));
    assert.equal(r.productName, "Comfort Colors 1717");
    assert.equal(r.productCreated, true);
    assert.equal(r.added, 2 * style.sizes.length);
    const p = await prisma.blankProduct.findUnique({ where: { name: "Comfort Colors 1717" }, include: { stocks: true } });
    assert.equal(p!.garmentType, "T-Shirt");
    assert.equal(p!.supplierCode, "1717");
    assert.ok(p!.stocks.every((s) => s.quantity === 0));

    const again = await svc.addStyleToStock("cc-1717", names(3));
    assert.equal(again.productCreated, false);
    assert.equal(again.added, style.sizes.length);
    assert.equal(again.skipped, 2 * style.sizes.length);
    assert.equal(await prisma.blankStock.count(), 3 * style.sizes.length);
  });
});

describe("modelden profil", () => {
  test("pasif yerel profil; Size/Color varyasyonlari; kutuphane tonu kazanir; model bagli; sablon kodlari", async () => {
    const light = style.colors.find((c) => c.shade === "light")!;
    await lib.createColor(light.name, "dark");
    const pick = [light.name, ...style.colors.filter((c) => c.name !== light.name).slice(0, 2).map((c) => c.name)];
    const r = await svc.createProfileFromStyle("cc-1717", pick);
    assert.equal(r.name, "Comfort Colors 1717 Tee");
    assert.equal(r.linkedStock, false);
    const row = await prisma.listingProfile.findUnique({ where: { id: r.id } });
    assert.equal(row!.isActive, false);
    assert.equal(row!.catalogStyle, "cc-1717");
    for (const code of ["{size_chart}", "{fabric}", "{brand}", "{care}"]) assert.ok(row!.description.includes(code));
    const repo = await import("@/lib/repositories/profiles");
    const dto = (await repo.getProfile(r.id))!;
    assert.equal(dto.catalogStyle, "cc-1717");
    assert.deepEqual(dto.variationModel.variations.map((v) => [v.name, v.isColor, v.values.length]), [["Size", false, style.sizes.length], ["Color", true, 3]]);
    assert.equal(dto.variationModel.variations[1].values.find((v) => v.value === light.name)!.shade, "dark");
  });

  test("ayni ad varsa numaralanir; bos urun varsa stok kurali baglanir", async () => {
    await svc.addStyleToStock("cc-1717", names(1));
    const a = await svc.createProfileFromStyle("cc-1717", names(2));
    const b = await svc.createProfileFromStyle("cc-1717", names(2));
    assert.equal(a.linkedStock, true);
    assert.equal(b.name, "Comfort Colors 1717 Tee (2)");
    const rules = await prisma.profileStockRule.findMany({ where: { profileId: a.id } });
    assert.equal(rules.length, 1);
    assert.equal(rules[0].sizePrefix, "");
  });

  test("cok fazla renk ve renksiz istek hata verir; profil olusmaz", async () => {
    const g = findStyle("gildan-5000")!;
    await assert.rejects(svc.createProfileFromStyle("gildan-5000", g.colors.map((c) => c.name)), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.tooMany");
    await assert.rejects(svc.createProfileFromStyle("gildan-5000", []), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.pickColors");
    assert.equal(await prisma.listingProfile.count(), 0);
  });

  test("Gildan 20 karakteri asan Heather adlari kisaltilir (profil, kutuphane ve stok ayni adi kullanir)", async () => {
    const g = findStyle("gildan-64000")!;
    const long = g.colors.filter((c) => c.name.length > 20).map((c) => c.name);
    assert.ok(long.length > 0);
    const r = await svc.createProfileFromStyle("gildan-64000", long);
    const repo = await import("@/lib/repositories/profiles");
    const dto = (await repo.getProfile(r.id))!;
    const values = dto.variationModel.variations[1].values.map((v) => v.value);
    assert.ok(values.every((v) => [...v].length <= 20), values.join(","));
    await svc.addStyleColorsToLibrary("gildan-64000", long);
    const libNames = (await prisma.mockupColor.findMany()).map((c) => c.name).sort();
    assert.deepEqual(libNames, [...values].sort());
  });
});
