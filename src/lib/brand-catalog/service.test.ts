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
  for (const t of ["LibraryMockup", "MockupColor", "ListingProfile", "Setting", "CatalogColor"]) await scratch.client.execute(`DELETE FROM "${t}"`);
});

const style = findStyle("cc-1717")!;
/** Modelin renkleri artik veritabanindadir: testler once kullanicinin ekleyecegi gibi renk ekler. */
const SEED = [
  { name: "Black", shade: "dark" as const },
  { name: "White", shade: "light" as const },
  { name: "Pepper" },
  { name: "Butter" },
  { name: "Bay" },
  { name: "Chalky Mint" },
];
const NAMES = SEED.map((c) => c.name);
const names = (n: number) => NAMES.slice(0, n);
async function seed(key = "cc-1717") {
  await svc.addStyleColors(key, SEED);
}

describe("model renkleri (veritabani)", () => {
  test("ad yazilinca renk kodu ve ton otomatik; tekrarlar atlanir; elle degistirme ve otomatige donme", async () => {
    const r = await svc.addStyleColors("cc-1717", [{ name: "Pepper" }, { name: " pepper " }, { name: "Neon Something Blue" }, { name: "Qwerty" }]);
    assert.deepEqual(r, { added: 3, skipped: 1 });
    const rows = await svc.listStyleColors("cc-1717");
    const pepper = rows.find((c) => c.name === "Pepper")!;
    assert.equal(pepper.hex, "#4A4149");
    assert.equal(pepper.shade, "dark");
    assert.ok(rows.find((c) => c.name === "Neon Something Blue")!.hex);
    assert.equal(rows.find((c) => c.name === "Qwerty")!.hex, null);
    await svc.updateStyleColor(pepper.id, { hex: "#ff0000" });
    assert.equal((await svc.listStyleColors("cc-1717")).find((c) => c.id === pepper.id)!.hex, "#FF0000");
    await svc.updateStyleColor(pepper.id, { hex: null });
    assert.equal((await svc.listStyleColors("cc-1717")).find((c) => c.id === pepper.id)!.hex, "#4A4149");
    assert.equal(await svc.deleteStyleColors("cc-1717", [pepper.id]), 1);
    assert.deepEqual((await svc.colorCountsByStyle())["cc-1717"], 2);
  });

  test("baska modelden kopyalama; bilinmeyen model hata", async () => {
    await seed("cc-1717");
    const r = await svc.copyStyleColors("cc-1717", "cc-1745");
    assert.deepEqual(r, { added: SEED.length, skipped: 0 });
    assert.equal((await svc.copyStyleColors("cc-1717", "cc-1745")).skipped, SEED.length);
    await assert.rejects(svc.addStyleColors("yok", [{ name: "Black" }]), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.unknownStyle");
  });
});

describe("bos mockup renkleri", () => {
  test("eksikler katalog tonuyla eklenir, var olan adlar (buyuk/kucuk harf duyarsiz) atlanir ve tonu degismez", async () => {
    await seed();
    const existing = { name: "White" };
    await lib.createColor(existing.name.toUpperCase(), "dark"); // kullanicinin tonu: dark
    const pick = [existing.name, "Black", "Pepper"];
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
    await seed();
    await lib.setColorSort("alpha");
    await svc.addStyleColorsToLibrary("cc-1717", names(5));
    const rows = await prisma.mockupColor.findMany({ orderBy: { rank: "asc" } });
    const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name, "tr"));
    assert.deepEqual(rows.map((r) => r.name), sorted.map((r) => r.name));
  });
});

describe("modelden profil", () => {
  test("pasif yerel profil; Size/Color varyasyonlari; kutuphane tonu kazanir; sablon kodlari", async () => {
    await seed();
    const light = { name: "White" };
    await lib.createColor(light.name, "dark");
    const pick = [light.name, "Black", "Butter"];
    const r = await svc.createProfileFromStyle("cc-1717", pick);
    assert.equal(r.name, "Comfort Colors 1717 Tee");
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

  test("ayni ad varsa numaralanir", async () => {
    await seed();
    const a = await svc.createProfileFromStyle("cc-1717", names(2));
    const b = await svc.createProfileFromStyle("cc-1717", names(2));
    assert.equal(b.name, "Comfort Colors 1717 Tee (2)");
    assert.ok(a.id);
  });

  test("cok fazla renk ve renksiz istek hata verir; profil olusmaz", async () => {
    await svc.addStyleColors("gildan-5000", Array.from({ length: 60 }, (_, i) => ({ name: `Renk ${i + 1}` })));
    const all = (await svc.listStyleColors("gildan-5000")).map((c) => c.name);
    await assert.rejects(svc.createProfileFromStyle("gildan-5000", all), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.tooMany");
    await assert.rejects(svc.createProfileFromStyle("gildan-5000", []), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.pickColors");
    assert.equal(await prisma.listingProfile.count(), 0);
  });

  test("Gildan 20 karakteri asan Heather adlari kisaltilir (profil ve kutuphane ayni adi kullanir)", async () => {
    const long = ["Heather Military Green", "Heather Athletic Maroon"];
    await svc.addStyleColors("gildan-64000", long.map((name) => ({ name })));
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
