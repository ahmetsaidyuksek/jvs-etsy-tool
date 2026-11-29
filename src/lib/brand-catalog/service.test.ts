// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/brand-catalog/service.test.ts
// Gecici SQLite; Drive ve Etsy'ye hic cikilmaz.
import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
type Svc = typeof import("./service");
let scratch: ScratchDb;
let prisma: Db;
let svc: Svc;
let lib: typeof import("@/lib/mockup-library/service");
let tree: typeof import("./tree");
/** Her testten once olusturulan modellerin kimlikleri */
const K = { cc: "", cc2: "", g: "", g64: "" };
const CC_SIZES = ["S", "M", "L", "XL", "2XL", "3XL", "4XL"];

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  ({ prisma } = await import("@/lib/db"));
  svc = await import("./service");
  lib = await import("@/lib/mockup-library/service");
  tree = await import("./tree");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});
beforeEach(async () => {
  for (const t of ["LibraryMockup", "MockupColor", "ListingProfile", "Setting", "CatalogModelColor", "CatalogModel", "CatalogBrand", "CatalogCategory"]) await scratch.client.execute(`DELETE FROM "${t}"`);
  const cat = await tree.createCategory("Giyim");
  const cc = await tree.createBrand(cat, "Comfort Colors");
  const g = await tree.createBrand(cat, "Gildan");
  K.cc = await tree.createModel(cc, { code: "1717", name: "Heavyweight Adult Tee", kind: "T-Shirt", sizes: CC_SIZES });
  K.cc2 = await tree.createModel(cc, { code: "1745", name: "Color Blast Tee", kind: "T-Shirt", sizes: CC_SIZES });
  K.g = await tree.createModel(g, { code: "5000", name: "Heavy Cotton Tee", kind: "T-Shirt", sizes: ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"] });
  K.g64 = await tree.createModel(g, { code: "64000", name: "Softstyle Tee", kind: "T-Shirt", sizes: ["S", "M", "L"] });
});

/** Renkler ortak listede (Katalog -> Renkler); testler once listeye renk ekler, modeller bu listeden secer. */
const SEED = [
  { name: "Black", shade: "dark" as const },
  { name: "White", shade: "light" as const },
  { name: "Pepper", shade: "dark" as const },
  { name: "Butter", shade: "light" as const },
  { name: "Bay", shade: "light" as const },
  { name: "Chalky Mint", shade: "light" as const },
];
async function seedList(): Promise<Record<string, string>> {
  for (const c of SEED) await lib.createColor(c.name, c.shade);
  const rows = await prisma.mockupColor.findMany();
  return Object.fromEntries(rows.map((r) => [r.name, r.id]));
}

describe("ortak renk listesi ve model renkleri", () => {
  test("model yalnizca listedeki renkleri alir; tekrarlar ve bilinmeyen kimlikler atlanir", async () => {
    const ids = await seedList();
    const r = await svc.addStyleColors(K.cc, [ids.Black, ids.Pepper, ids.Black, "yok-boyle-renk"]);
    assert.deepEqual(r, { added: 2, skipped: 2 });
    const rows = await svc.listStyleColors(K.cc);
    assert.deepEqual(rows.map((c) => c.name).sort(), ["Black", "Pepper"]);
    assert.equal(rows.find((c) => c.name === "Black")!.shade, "dark");
    assert.equal(await prisma.mockupColor.count(), SEED.length, "modele eklemek listeye yeni renk olusturmaz");
  });

  test("ayni renk birden cok modelde; listede yeniden adlandirma her modele yansir", async () => {
    const ids = await seedList();
    await svc.addStyleColors(K.cc, [ids.White]);
    await svc.addStyleColors(K.g, [ids.White]);
    await lib.updateColor(ids.White, { name: "Bright White" });
    assert.deepEqual((await svc.listStyleColors(K.cc)).map((c) => c.name), ["Bright White"]);
    assert.deepEqual((await svc.listStyleColors(K.g)).map((c) => c.name), ["Bright White"]);
    assert.deepEqual(await svc.colorCountsByStyle(), { [K.cc]: 1, [K.g]: 1 });
  });

  test("modelden cikarma listeyi silmez; listeden silme modelden de dusurur; kopyalama", async () => {
    const ids = await seedList();
    await svc.addStyleColors(K.cc, [ids.Black, ids.White, ids.Bay]);
    assert.equal(await svc.removeStyleColors(K.cc, [ids.Bay]), 1);
    assert.equal(await prisma.mockupColor.count(), SEED.length);
    const copied = await svc.copyStyleColors(K.cc, K.cc2);
    assert.equal(copied.added, 2);
    await lib.deleteColor(ids.Black);
    assert.deepEqual((await svc.listStyleColors(K.cc2)).map((c) => c.name), ["White"]);
    await assert.rejects(svc.addStyleColors("yok", [ids.White]), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.unknownStyle");
  });

  test("renk adi en fazla 20 karakter (Etsy ile ayni ad)", async () => {
    await assert.rejects(lib.createColor("Heather Military Green", "dark"));
    await lib.createColor("Hthr Military Green", "dark");
    assert.equal(await prisma.mockupColor.count(), 1);
  });
});

describe("modelden profil", () => {
  test("pasif yerel profil; Size/Color varyasyonlari modelin renkleri ve listedeki tonlarla; sablon kodlari", async () => {
    const ids = await seedList();
    await svc.addStyleColors(K.cc, [ids.White, ids.Black, ids.Butter]);
    await lib.updateColor(ids.White, { shade: "dark" });
    const r = await svc.createProfileFromStyle(K.cc);
    assert.equal(r.name, "Comfort Colors 1717 Tee");
    const row = await prisma.listingProfile.findUnique({ where: { id: r.id } });
    assert.equal(row!.isActive, false);
    assert.equal(row!.catalogStyle, K.cc);
    for (const code of ["{size_chart}", "{fabric}", "{brand}", "{care}"]) assert.ok(row!.description.includes(code));
    const repo = await import("@/lib/repositories/profiles");
    const dto = (await repo.getProfile(r.id))!;
    assert.deepEqual(dto.variationModel.variations.map((v) => [v.name, v.isColor, v.values.length]), [["Size", false, CC_SIZES.length], ["Color", true, 3]]);
    assert.equal(dto.variationModel.variations[1].values.find((v) => v.value === "White")!.shade, "dark");
  });

  test("ayni ad varsa numaralanir", async () => {
    const ids = await seedList();
    await svc.addStyleColors(K.cc, [ids.Black, ids.White]);
    const a = await svc.createProfileFromStyle(K.cc);
    const b = await svc.createProfileFromStyle(K.cc);
    assert.equal(b.name, "Comfort Colors 1717 Tee (2)");
    assert.ok(a.id);
  });

  test("renksiz model ya da cok fazla renk hata verir; profil olusmaz", async () => {
    await assert.rejects(svc.createProfileFromStyle(K.cc), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.pickColors");
    for (let i = 1; i <= 60; i++) await lib.createColor(`Renk ${i}`, "light");
    const all = (await prisma.mockupColor.findMany()).map((c) => c.id);
    await svc.addStyleColors(K.g, all);
    await assert.rejects(svc.createProfileFromStyle(K.g), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.tooMany");
    assert.equal(await prisma.listingProfile.count(), 0);
  });
});

describe("model ayrintilari", () => {
  test("olusturma: renkler listeden, beden basina maliyet, kombinasyonlar, kategori (ana turden varsayilan)", async () => {
    const ids = await seedList();
    const cat = (await tree.listCategories())[0];
    await tree.setCategoryTaxonomy(cat.id, 482);
    const brand = (await tree.getCategoryTree(cat.id))!.brands[0];
    const id = await tree.createModel(brand.id, {
      name: "Crewneck",
      sizes: ["S", " M ", "s", "3XL"],
      sizeChart: { S: { width: 20, length: 27, sleeve: 0 }, XX: { width: 1, length: 1, sleeve: 1 } },
      costs: { S: 4.256, M: 4.2, yok: 9 },
      colorIds: [ids.Black, ids.Pepper, "yok"],
      unavailable: ["3XL|" + ids.Pepper, "S|" + ids.White],
    });
    const st = (await tree.getCatalogStyle(id))!;
    assert.deepEqual(st.sizes, ["S", "M", "3XL"]);
    assert.deepEqual(Object.keys(st.sizeChart), ["S"]);
    assert.deepEqual(st.costs, { S: 4.26, M: 4.2 });
    assert.deepEqual([...(st.colorIds ?? [])].sort(), [ids.Black, ids.Pepper].sort());
    assert.deepEqual(st.unavailable, ["3XL|" + ids.Pepper]);
    assert.equal(st.taxonomyId, 482);
    assert.equal(st.ownTaxonomyId, null);
    await tree.setModelTaxonomy(id, 1156);
    assert.equal((await tree.getCatalogStyle(id))!.taxonomyId, 1156);
    // guncelleme: renk cikinca o rengin kombinasyonu duser; renkler verilmezse korunur
    await tree.updateModel(id, { name: "Crewneck", sizes: ["S", "M", "3XL"], colorIds: [ids.Black] });
    const st2 = (await tree.getCatalogStyle(id))!;
    assert.deepEqual(st2.colorIds, [ids.Black]);
    assert.deepEqual(st2.unavailable, []);
    await tree.updateModel(id, { name: "Crewneck 2", sizes: ["S"] });
    assert.deepEqual((await tree.getCatalogStyle(id))!.colorIds, [ids.Black]);
    assert.deepEqual(await tree.setModelUnavailable(id, ["S|" + ids.Black, "M|" + ids.Black]), ["S|" + ids.Black]);
  });
});

describe("ana tur -> marka -> model", () => {
  test("listeleme, ad cakismasi, model ayrintisi", async () => {
    const cats = await tree.listCategories();
    assert.deepEqual(cats.map((c) => [c.name, c.brands, c.models]), [["Giyim", 2, 4]]);
    await assert.rejects(tree.createCategory(" giyim ".replace("g", "G")), (e: unknown) => e instanceof svc.CatalogError && e.key === "ctlg.err.exists");
    const t = await tree.getCategoryTree(cats[0].id);
    assert.deepEqual(t!.brands.map((b) => [b.name, b.models.length]), [["Comfort Colors", 2], ["Gildan", 2]]);
    const style = await tree.getCatalogStyle(K.cc);
    assert.equal(style!.brand, "Comfort Colors");
    assert.equal(style!.category, "Giyim");
    assert.deepEqual(style!.sizes, CC_SIZES);
    await tree.updateModel(K.cc, { name: "Tee", code: "1717", sizes: ["S"], sizeChart: { S: { width: 1, length: 2, sleeve: 3 } } });
    const after = await tree.getCatalogStyle(K.cc);
    assert.deepEqual(after!.sizeChart, { S: { width: 1, length: 2, sleeve: 3 } });
    const reg = await tree.loadCatalogRegistry();
    assert.equal(reg.length, 4);
  });

  test("silme: model renk baglantilari ve profillerdeki model baglantisi da temizlenir", async () => {
    const ids = await seedList();
    await svc.addStyleColors(K.cc, [ids.Black]);
    await prisma.listingProfile.create({ data: { name: "P", description: "", price: 100, catalogStyle: K.cc } });
    const cat = (await tree.listCategories())[0];
    await tree.deleteCategory(cat.id);
    assert.equal(await prisma.catalogModel.count(), 0);
    assert.equal(await prisma.catalogBrand.count(), 0);
    assert.equal(await prisma.catalogModelColor.count(), 0);
    assert.equal(await prisma.mockupColor.count(), SEED.length, "ortak renkler kalir");
    assert.equal((await prisma.listingProfile.findFirst())!.catalogStyle, null);
  });
});
