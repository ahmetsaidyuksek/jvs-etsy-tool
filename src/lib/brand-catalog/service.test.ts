// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/brand-catalog/service.test.ts
// Gecici SQLite; Drive ve Etsy'ye hic cikilmaz.
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope, businessBeforeEach as beforeEach } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before, describe } from "node:test";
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
  await seedBusinessScope();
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
  for (const t of ["LibraryMockup", "MockupColor", "ListingProfile", "Setting", "CatalogModelColor", "CatalogModel", "CatalogBrand", "CatalogBrandIdentity", "CatalogCategory"]) await scratch.client.execute(`DELETE FROM "${t}"`);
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

  test("modelden cikarma listeyi silmez; listeden silme modelden de dusurur", async () => {
    const ids = await seedList();
    await svc.addStyleColors(K.cc, [ids.Black, ids.White, ids.Bay]);
    assert.equal(await svc.removeStyleColors(K.cc, [ids.Bay]), 1);
    assert.equal(await prisma.mockupColor.count(), SEED.length);
    await svc.addStyleColors(K.cc2, [ids.Black, ids.White]);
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

  test("renksiz model hata verir; cok fazla renkte 400 sinirina sigacak kadar renk alinir", async () => {
    await assert.rejects(svc.createProfileFromStyle(K.cc), (e: unknown) => e instanceof svc.CatalogError && e.key === "brand.err.pickColors");
    for (let i = 1; i <= 60; i++) await lib.createColor(`Renk ${i}`, "light");
    const all = (await prisma.mockupColor.findMany()).map((c) => c.id);
    await svc.addStyleColors(K.g, all);
    await svc.createProfileFromStyle(K.g);
    const p = await prisma.listingProfile.findFirstOrThrow({ select: { variationsJson: true } });
    const vars = (JSON.parse(p.variationsJson ?? "{}") as { variations: { isColor: boolean; values: unknown[] }[] }).variations;
    const products = vars.reduce((n, v) => n * v.values.length, 1);
    assert.ok(products <= 400, `toplam ${products}`);
    assert.ok(vars.find((v) => v.isColor)!.values.length < 60, "renkler kirpildi");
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

describe("cok modelli profil", () => {
  test("Style x Size x Color; olmayan beden/renk ve tablo kapali; maliyet = beden + genel; ana model kategorisi; modeller kaydedilir", async () => {
    const ids = await seedList();
    // Ti-sort (cc): S,M,L,XL,2XL,3XL,4XL; Black, White, Pepper; 3XL|Pepper kapali; maliyet S=4
    await svc.addStyleColors(K.cc, [ids.Black, ids.White, ids.Pepper]);
    await tree.updateModel(K.cc, { name: "Heavyweight Adult Tee", code: "1717", kind: "T-Shirt", sizes: CC_SIZES, costs: { S: 4 }, unavailable: [`3XL|${ids.Pepper}`], taxonomyId: 482 });
    // Sweat (g64): S,M,L; Black, Butter
    await svc.addStyleColors(K.g64, [ids.Black, ids.Butter]);
    await prisma.setting.create({ data: { key: "cost_defaults", value: JSON.stringify({ print: 3, packaging: 0.5, shipping: 0, other: 0 }) } });

    const rep = await svc.previewProfileFromModels([{ id: K.cc, label: "T-Shirt" }, { id: K.g64, label: "Softstyle" }], { layout: "split" });
    assert.deepEqual(rep.errors, []);
    assert.deepEqual(rep.sizes, CC_SIZES);
    assert.deepEqual(rep.colors, ["Black", "Butter", "Pepper", "White"]);
    assert.equal(rep.products, 2 * CC_SIZES.length * 4);
    // T-Shirt: Butter yok (7) + 3XL Pepper (1) = 8 kapali; Softstyle: 4 beden yok (4x4=16) + 3 bedende Pepper, White yok (6) = 22
    assert.deepEqual(rep.gaps.map((g) => g.closed), [8, 22]);
    assert.equal(rep.enabled, rep.products - 30);

    const r = await svc.createProfileFromModels([{ id: K.cc, label: "T-Shirt" }, { id: K.g64, label: "Softstyle" }], undefined, { layout: "split" });
    const repo = await import("@/lib/repositories/profiles");
    const dto = (await repo.getProfile(r.id))!;
    assert.deepEqual(dto.variationModel.variations.map((v) => v.name), ["Style", "Size", "Color"]);
    assert.equal(dto.taxonomyId, 482);
    assert.equal(dto.catalogStyle, K.cc);
    const off = dto.variationModel.combos.filter((c) => c.enabled === false).map((c) => c.keys.join("|"));
    assert.ok(off.includes("T-Shirt|3XL|Pepper"));
    assert.ok(off.includes("Softstyle|4XL|Black"));
    assert.ok(!off.includes("T-Shirt|S|Black"));
    const tS = dto.variationModel.combos.find((c) => c.keys.join("|") === "T-Shirt|S|Black")!;
    assert.equal(tS.costCents, 750); // 4 + 3 + 0.5
    const row = await prisma.listingProfile.findUnique({ where: { id: r.id } });
    assert.deepEqual(JSON.parse(row!.catalogModels), [{ id: K.cc, label: "T-Shirt" }, { id: K.g64, label: "Softstyle" }]);
    assert.ok(row!.description.includes("{models}"));

    // Modellerden guncelle: fiyat korunur, yeni kapali kombinasyon gelir
    const vm = dto.variationModel;
    await repo.setProfileVariations(r.id, {
      variations: vm.variations.map((v) => ({ name: v.name, isColor: v.isColor, values: v.values.map((x) => ({ value: x.value, shade: x.shade, ...(v.name === "Style" && x.value === "T-Shirt" ? { price: 29.5 } : {}) })) })),
      priceMode: "variation:0",
      combos: vm.combos.map((c) => ({ keys: c.keys, cost: c.costCents == null ? null : c.costCents / 100, ...(c.enabled === false ? { enabled: false } : {}) })),
    });
    await tree.setModelUnavailable(K.cc, [`3XL|${ids.Pepper}`, `M|${ids.White}`]);
    const pv = await svc.previewProfileSync(r.id);
    assert.ok(pv.changes.includes("closed:1"), pv.changes.join(";"));
    await svc.applyProfileSync(r.id);
    const after = (await repo.getProfile(r.id))!.variationModel;
    assert.equal(after.priceMode, "variation:0");
    assert.equal(after.variations[0].values.find((x) => x.value === "T-Shirt")!.priceCents, 2950);
    assert.ok(after.combos.some((c) => c.keys.join("|") === "T-Shirt|M|White" && c.enabled === false));
    assert.deepEqual((await svc.previewProfileSync(r.id)).changes, []);
  });

  test("tek model: Size x Color, beden maliyeti degere, tablo kapalilari; ayni Style adi hata", async () => {
    const ids = await seedList();
    await svc.addStyleColors(K.cc, [ids.Black, ids.White]);
    await tree.updateModel(K.cc, { name: "Tee", code: "1717", sizes: ["S", "M"], costs: { M: 5 }, unavailable: [`S|${ids.White}`] });
    const r = await svc.createProfileFromStyle(K.cc);
    const repo = await import("@/lib/repositories/profiles");
    const vm = (await repo.getProfile(r.id))!.variationModel;
    assert.deepEqual(vm.variations.map((v) => v.name), ["Size", "Color"]);
    assert.equal(vm.variations[0].values.find((x) => x.value === "M")!.costCents, 500);
    assert.ok(vm.combos.some((c) => c.keys.join("|") === "S|White" && c.enabled === false));
    const bad = await svc.previewProfileFromModels([{ id: K.cc, label: "Tee" }, { id: K.cc2, label: "tee" }]);
    assert.ok(bad.errors.includes("dupLabels"));
  });
});

describe("ana tur -> marka -> model", () => {
  test("Etsy taxonomy import saves the exact ID, is idempotent, and preserves existing categories", async () => {
    const existing = (await tree.listCategories())[0];
    const imported = await tree.importTaxonomyCategory({ id: 12345, name: existing.name });
    assert.notEqual(imported.id, existing.id);
    assert.equal(imported.taxonomyId, 12345);
    assert.equal(imported.name, existing.name + " (#12345)");
    assert.deepEqual(await tree.importTaxonomyCategory({ id: 12345, name: "Changed name" }), imported);
    assert.equal((await tree.getCategoryTree(existing.id))?.brands.length, 2);
    assert.equal((await tree.getCategoryTree(imported.id))?.taxonomyId, 12345);
    assert.equal((await tree.listCategories()).length, 2);
  });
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

test("catalog-wide model index includes distinct categories and effective Etsy IDs", async () => {
  const idx = await import("./model-index-query");
  const category = await tree.createCategory("Home");
  await tree.setCategoryTaxonomy(category, 600);
  const brand = await tree.createBrand(category, "Studio");
  const candle = await tree.createModel(brand, { name: "Amber Candle" });
  const ornament = await tree.createModel(brand, { name: "Ornament", taxonomyId: 601 });
  const all = await idx.listModelIndex();
  assert.equal(all.length, 6);
  await prisma.modelMedia.create({data:{modelId:candle,fileName:"cover.jpg",title:"Cover",driveFileId:"cover-test",mimeType:"image/jpeg",sizeBytes:100,status:"uploaded"}});
  const branch=await idx.listModelIndex(category);
  assert.deepEqual(branch.map(row=>row.id).sort(),[candle,ornament].sort());
  assert.ok(branch.find(row=>row.id===candle)?.imageId);
  assert.equal(branch.find(row=>row.id===ornament)?.imageId,undefined);
  assert.ok(!JSON.stringify(branch).includes("cover-test"));
  assert.equal(all.find((m) => m.id === candle)?.taxonomyId, 600);
  assert.equal(all.find((m) => m.id === ornament)?.taxonomyId, 601);
  assert.equal(all.find((m) => m.id === K.cc)?.brand, "Comfort Colors");
  assert.equal(all.find((m) => m.id === candle)?.category, "Home");
});

test("custom subcategories are scoped to the main category, accept brandless models and inherit Etsy mapping", async () => {
  const subs = await import("./subcategories");
  const idx = await import("./model-index-query");
  const clothing = (await tree.listCategories()).find((c) => c.name === "Giyim")!;
  const home = await tree.createCategory("Home");
  await tree.setCategoryTaxonomy(clothing.id, 111);
  const adult = await subs.createSubcategory(clothing.id, "Adult");
  const homeAdult = await subs.createSubcategory(home, "Adult");
  assert.notEqual(adult, homeAdult);
  const imported = await subs.importTaxonomySubcategory(home, { id: 555, name: "Adult" });
  assert.equal(imported.taxonomyId, 555);
  assert.notEqual(imported.id, homeAdult);
  assert.equal((await subs.importTaxonomySubcategory(home, { id: 555, name: "Adult" })).id, imported.id);
  await assert.rejects(subs.createSubcategory(clothing.id, "Adult"));
  await subs.setSubcategoryTaxonomy(adult, 222);
  await subs.assignModelsToSubcategory(clothing.id, adult, [K.cc, K.cc2]);
  assert.equal((await tree.getCatalogStyle(K.cc))?.taxonomyId, 222);
  await tree.setModelTaxonomy(K.cc, 333);
  assert.equal((await tree.getCatalogStyle(K.cc))?.taxonomyId, 333);
  assert.equal((await tree.getCatalogStyle(K.g))?.taxonomyId, 111);
  const candle = await subs.createSubcategoryModel(home, homeAdult, null, { name: "Amber Jar Candle" });
  const model = await tree.getCatalogStyle(candle);
  assert.equal(model?.subcategoryId, homeAdult);
  assert.equal(model?.brand, "Unbranded");
  assert.equal((await idx.listModelIndex()).find((m) => m.id === K.cc2)?.subcategoryId, adult);
  assert.equal((await idx.listModelIndex()).find((m) => m.id === K.cc2)?.taxonomyId, 222);
  assert.equal((await subs.listSubcategories(clothing.id))[0].models, 2);
  await assert.rejects(subs.assignModelsToSubcategory(home, homeAdult, [candle, K.cc]));
  await assert.rejects(subs.assignModelsToSubcategory(clothing.id, homeAdult, [K.cc]));
  assert.equal((await tree.getCatalogStyle(K.cc))?.subcategoryId, adult);
  await assert.rejects(subs.createSubcategoryModel(home, homeAdult, model!.brandId, { name: "" }));
  await assert.rejects(subs.createSubcategoryModel(clothing.id, adult, model!.brandId, { name: "Invalid" }));
  await prisma.listingProfile.create({ data: { name: "LegacyProfile", description: "", price: 100, catalogStyle: K.cc2, taxonomyId: 111 } });
  await subs.renameSubcategory(adult, "Adults");
  assert.equal((await tree.getCatalogStyle(K.cc2))?.subcategory, "Adults");
  await subs.deleteSubcategory(adult);
  assert.equal((await tree.getCatalogStyle(K.cc2))?.subcategoryId, null);
  assert.equal((await tree.getCatalogStyle(K.cc2))?.taxonomyId, 111);
  assert.equal((await prisma.listingProfile.findFirst({ where: { name: "LegacyProfile" } }))?.catalogStyle, K.cc2);
  assert.equal((await prisma.listingProfile.findFirst({ where: { name: "LegacyProfile" } }))?.taxonomyId, 111);
  assert.equal((await tree.getCatalogStyle(K.cc))?.taxonomyId, 333);
});

test("brands are explicitly linked within each Etsy subcategory; models require that membership", async () => {
  const subs = await import("./subcategories");
  const clothing = (await tree.listCategories())[0];
  await tree.setCategoryTaxonomy(clothing.id, 100);
  const shirts = (await subs.importTaxonomySubcategory(clothing.id, { id: 101, name: "T-Shirts" })).id;
  const hoodies = (await subs.importTaxonomySubcategory(clothing.id, { id: 102, name: "Hoodies" })).id;
  const brand = await subs.addSubcategoryBrand(clothing.id, shirts, "Comfort Colors");
  assert.deepEqual((await subs.listSubcategoryBrands(clothing.id, shirts)).map((b) => b.id), [brand.id]);
  assert.deepEqual(await subs.listSubcategoryBrands(clothing.id, hoodies), []);
  await assert.rejects(subs.createPlacedModel(clothing.id, hoodies, brand.id, { name: "Invalid" }));
  const shirt = await subs.createPlacedModel(clothing.id, shirts, brand.id, { code: "1717", name: "Tee" });
  assert.equal((await tree.getCatalogStyle(shirt))?.subcategoryId, shirts);
  assert.equal((await tree.getCatalogStyle(shirt))?.taxonomyId, 101);
  const same = await subs.addSubcategoryBrand(clothing.id, hoodies, "comfort colors");
  assert.equal(same.id, brand.id);
  const hoodie = await subs.createPlacedModel(clothing.id, hoodies, same.id, { code: "1567", name: "Hoodie" });
  assert.equal((await tree.getCatalogStyle(hoodie))?.taxonomyId, 102);
  assert.equal((await tree.getBrandView(brand.id))?.models.filter((m) => m.subcategoryId === shirts).length, 1);
  const home = await tree.createCategory("Home");
  await assert.rejects(subs.addSubcategoryBrand(home, shirts, "Other"));
  await subs.deleteSubcategory(shirts);
  assert.equal((await subs.listSubcategoryBrands(clothing.id, hoodies))[0].id, brand.id);
});

test("standalone directory brands are reusable in multiple category roots and keep their identity", async () => {
  const { createDirectoryBrand, listDirectoryBrands, listDirectoryBrandNames, getDirectoryBrand } = await import("./brand-directory");
  const subs = await import("./subcategories");
  const b = await createDirectoryBrand("Sample Brand");
  assert.equal((await createDirectoryBrand(" sample brand ")).id,b.id);
  assert.deepEqual((await listDirectoryBrands()).find(x=>x.id===b.id),{id:b.id,name:"Sample Brand",categories:0,models:0});
  assert.ok((await listDirectoryBrandNames()).includes("Sample Brand"));
  const catA=await tree.createCategory("Brand apparel");
  const catB=await tree.createCategory("Brand home");
  const subA=(await subs.importTaxonomySubcategory(catA,{id:401,name:"T-shirts"})).id;
  const subB=(await subs.importTaxonomySubcategory(catB,{id:402,name:"Cups"})).id;
  const placedA=await subs.addSubcategoryBrand(catA,subA,"sample brand");
  const placedB=await subs.addSubcategoryBrand(catB,subB,"Sample Brand");
  assert.equal(placedA.name,"Sample Brand");
  assert.equal(placedB.name,"Sample Brand");
  assert.equal((await prisma.catalogBrand.findUnique({where:{id:placedA.id}}))?.identityId,b.id);
  assert.equal((await prisma.catalogBrand.findUnique({where:{id:placedB.id}}))?.identityId,b.id);
  const a=await subs.createPlacedModel(catA,subA,placedA.id,{name:"Test shirt"});
  const c=await subs.createPlacedModel(catB,subB,placedB.id,{name:"Test cup"});
  assert.deepEqual(new Set((await getDirectoryBrand(b.id))?.models.map(m=>m.id)),new Set([a,c]));
  assert.deepEqual((await listDirectoryBrands()).find(x=>x.id===b.id),{id:b.id,name:"Sample Brand",categories:2,models:2});
  await assert.rejects(createDirectoryBrand("Unbranded"));
  const unbranded=await subs.addSubcategoryBrand(catB,subB,"Unbranded");
  assert.equal((await prisma.catalogBrand.findUnique({where:{id:unbranded.id}}))?.identityId,null);
});
test("Generate filters profile model references and hidden palette links", async () => {
  const { getBusinessScope, runWithTestScope } = await import("@/lib/business-scope");
  const { availableProfiles } = await import("@/lib/profiles/availability");
  const scope = await getBusinessScope();
  const colors = await seedList();
  await tree.updateModel(K.cc, { code: "1717", name: "Tee", sizes: CC_SIZES, colorIds: [colors.Black, colors.White] });
  const profile = await prisma.listingProfile.create({
    data: { name: "Scoped catalog", description: "", price: 100, catalogStyle: K.cc },
  });
  const canUse = (grants: NonNullable<typeof scope.grants>) =>
    runWithTestScope({ ...scope, grants }, async () => (await availableProfiles([profile.id])).has(profile.id));
  assert.equal(await canUse({ CatalogModel: [K.g] }), false);
  assert.equal(await canUse({ CatalogModel: [K.cc], MockupColor: [colors.White] }), false);
  assert.equal(await canUse({ CatalogModel: [K.cc], MockupColor: [colors.White, colors.Black] }), true);
});
