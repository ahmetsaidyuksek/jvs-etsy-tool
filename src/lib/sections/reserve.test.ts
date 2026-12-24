// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sections/reserve.test.ts
// Gecici SQLite veritabani: SKU numarasi ayirma silinmis SKU bosluklarini once doldurur.
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope, businessBeforeEach as beforeEach } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let reserveSkus: typeof import("@/lib/sections/service").reserveSkus;
let reserveSkuNumber: typeof import("@/lib/sections/service").reserveSkuNumber;
let getSection: typeof import("@/lib/repositories/sections").getSection;

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma } = await import("@/lib/db"));
  ({ reserveSkus, reserveSkuNumber } = await import("@/lib/sections/service"));
  ({ getSection } = await import("@/lib/repositories/sections"));
});

after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

beforeEach(async () => {
  for (const t of ["SkuFile", "SkuDesign", "Sku", "Section"]) await scratch.client.execute(`DELETE FROM "${t}"`);
  await prisma.section.create({ data: { id: "s1", name: "Christmas", code: "CHR" } });
});

const codes = (rows: { code: string }[]) => rows.map((r) => r.code);

test("boş bölümde 1'den başlar", async () => {
  assert.deepEqual(codes(await reserveSkus("s1", 2)), ["CHR-0001", "CHR-0002"]);
});

test("10 SKU var, 7 silindi: yeni SKU 7'yi alır, sonraki 11'den devam eder", async () => {
  await reserveSkus("s1", 10);
  await prisma.sku.delete({ where: { workspaceId_code: { workspaceId: "owner", code: "CHR-0007" } } });
  assert.equal((await getSection("s1"))?.nextSkuCode, "CHR-0007");
  assert.deepEqual(codes(await reserveSkus("s1", 1)), ["CHR-0007"]);
  assert.deepEqual(codes(await reserveSkus("s1", 1)), ["CHR-0011"]);
  assert.equal((await getSection("s1"))?.nextSkuCode, "CHR-0012");
});

test("tek seferde birden çok SKU: önce boşluklar, sonra devamı", async () => {
  await reserveSkus("s1", 6);
  await prisma.sku.deleteMany({ where: { code: { in: ["CHR-0002", "CHR-0005"] } } });
  assert.deepEqual(codes(await reserveSkus("s1", 4)), ["CHR-0002", "CHR-0005", "CHR-0007", "CHR-0008"]);
});

test("bölümdeki tüm SKU'lar silinirse numara 1'e döner", async () => {
  await reserveSkus("s1", 3);
  await prisma.sku.deleteMany({ where: { sectionId: "s1" } });
  assert.equal((await getSection("s1"))?.nextSkuNumber, 1);
  assert.deepEqual(codes(await reserveSkus("s1", 1)), ["CHR-0001"]);
});

test("taşıma için numara ayırma da boşluğu kullanır", async () => {
  await reserveSkus("s1", 4);
  await prisma.sku.delete({ where: { workspaceId_code: { workspaceId: "owner", code: "CHR-0003" } } });
  const r = await reserveSkuNumber("s1");
  assert.equal(r.code, "CHR-0003");
});
