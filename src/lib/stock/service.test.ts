// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/stock/service.test.ts
// Gecici SQLite veritabani; gercek dev.db'ye/Turso'ya dokunmaz.
import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let svc: typeof import("./service");

let profileId = "";
let productA = "";
let productB = "";

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  ({ prisma } = await import("@/lib/db"));
  svc = await import("./service");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});
beforeEach(async () => {
  for (const t of ["StockMovement", "BlankStock", "ProfileStockRule", "BlankProduct", "EtsyTransaction", "EtsyReceipt", "Listing", "ListingProfile"]) await scratch.client.execute(`DELETE FROM "${t}"`);
  const profile = await prisma.listingProfile.create({ data: { name: "Tee", description: "d", price: 2000 } });
  profileId = profile.id;
  productA = (await prisma.blankProduct.create({ data: { name: "CC 1717 Short Sleeve" } })).id;
  productB = (await prisma.blankProduct.create({ data: { name: "CC 6014 Long Sleeve" } })).id;
  await prisma.profileStockRule.createMany({
    data: [
      { profileId, sizePrefix: "Short Sleeve", productId: productA },
      { profileId, sizePrefix: "Long Sleeve", productId: productB },
    ],
  });
  await prisma.etsyReceipt.create({ data: { receiptId: "R1", createdAt: new Date("2026-11-10T10:00:00Z") } });
});

async function tx(id: string, over: { color?: string | null; size?: string | null; quantity?: number; profileId?: string | null } = {}) {
  return prisma.etsyTransaction.create({
    data: {
      transactionId: id,
      receiptId: "R1",
      createdAt: new Date("2026-11-10T10:00:00Z"),
      etsyListingId: "1",
      color: over.color === undefined ? "Black" : over.color,
      size: over.size === undefined ? "Short Sleeve / M" : over.size,
      quantity: over.quantity ?? 1,
      profileId: over.profileId === undefined ? profileId : over.profileId,
    },
  });
}
const stock = (productId: string, color: string, size: string) => prisma.blankStock.findFirst({ where: { productId, color, size } });

describe("applyPrintedStock", () => {
  test("basildi: eslesen stoktan adet kadar duser, hareket yazar; satir yoksa olusturup eksiye indirir", async () => {
    await tx("t1", { quantity: 2 });
    await svc.setStockCell({ productId: productA, color: "Black", size: "M", quantity: 5, threshold: 1 });
    const r = await svc.applyPrintedStock(["t1"], true);
    assert.deepEqual(r, { deducted: 2, reverted: 0, unmatched: 0, changed: 1 });
    assert.equal((await stock(productA, "Black", "M"))!.quantity, 3);
    const moves = await prisma.stockMovement.findMany({ where: { reason: "print" } });
    assert.equal(moves.length, 1);
    assert.equal(moves[0].delta, -2);
    assert.equal(moves[0].transactionId, "t1");

    // satir yok -> olusur, eksiye iner
    await tx("t2", { color: "Red", size: "Long Sleeve / L" });
    await svc.applyPrintedStock(["t2"], true);
    assert.equal((await stock(productB, "Red", "L"))!.quantity, -1);
  });

  test("idempotent: ayni islem iki kez cift dusmez", async () => {
    await tx("t1");
    await svc.setStockCell({ productId: productA, color: "Black", size: "M", quantity: 5 });
    await svc.applyPrintedStock(["t1"], true);
    const again = await svc.applyPrintedStock(["t1"], true);
    assert.equal(again.changed, 0);
    assert.equal((await stock(productA, "Black", "M"))!.quantity, 4);
    assert.equal(await prisma.stockMovement.count({ where: { reason: "print" } }), 1);
  });

  test("isaret kaldirma geri ekler; tekrar kaldirma etkisiz; yeniden isaretleme tekrar dusurur", async () => {
    await tx("t1", { quantity: 3 });
    await svc.setStockCell({ productId: productA, color: "Black", size: "M", quantity: 10 });
    await svc.applyPrintedStock(["t1"], true);
    assert.equal((await stock(productA, "Black", "M"))!.quantity, 7);
    const un = await svc.applyPrintedStock(["t1"], false);
    assert.deepEqual([un.reverted, un.changed], [3, 1]);
    assert.equal((await stock(productA, "Black", "M"))!.quantity, 10);
    assert.equal((await svc.applyPrintedStock(["t1"], false)).changed, 0);
    await svc.applyPrintedStock(["t1"], true);
    assert.equal((await stock(productA, "Black", "M"))!.quantity, 7);
    // net hareket toplami = -3
    const sum = (await prisma.stockMovement.findMany({ where: { transactionId: "t1" } })).reduce((s, m) => s + m.delta, 0);
    assert.equal(sum, -3);
  });

  test("eslesme degisse de kaldirma eski stok satirina geri ekler", async () => {
    await tx("t1");
    await svc.setStockCell({ productId: productA, color: "Black", size: "M", quantity: 5 });
    await svc.applyPrintedStock(["t1"], true);
    await prisma.profileStockRule.deleteMany({ where: { profileId, sizePrefix: "Short Sleeve" } });
    await svc.applyPrintedStock(["t1"], false);
    assert.equal((await stock(productA, "Black", "M"))!.quantity, 5);
  });

  test("kalemde profil kaydi yoksa ilandan (etsyListingId) cozulur", async () => {
    await prisma.listing.create({ data: { title: "L", description: "d", price: 2000, etsyListingId: "777", state: "active", profileId } });
    await prisma.etsyTransaction.create({
      data: { transactionId: "t9", receiptId: "R1", createdAt: new Date("2026-11-10T10:00:00Z"), etsyListingId: "777", color: "Black", size: "Long Sleeve / M", quantity: 1 },
    });
    const r = await svc.applyPrintedStock(["t9"], true);
    assert.equal(r.unmatched, 0);
    assert.equal((await stock(productB, "Black", "M"))!.quantity, -1);
    await prisma.listing.deleteMany({ where: { etsyListingId: "777" } });
  });

  test("eslesmeyen kalem stoga dokunmaz ve sayilir", async () => {
    await tx("t1", { size: "Tank / S" });
    await tx("t2", { profileId: null });
    const r = await svc.applyPrintedStock(["t1", "t2"], true);
    assert.equal(r.unmatched, 2);
    assert.equal(await prisma.blankStock.count(), 0);
    assert.equal(await prisma.stockMovement.count(), 0);
  });

  test("renk buyuk/kucuk harf duyarsiz mevcut satiri kullanir", async () => {
    await tx("t1", { color: "black" });
    await svc.setStockCell({ productId: productA, color: "Black", size: "M", quantity: 4 });
    await svc.applyPrintedStock(["t1"], true);
    assert.equal(await prisma.blankStock.count(), 1);
    assert.equal((await stock(productA, "Black", "M"))!.quantity, 3);
  });
});

describe("setStockCell / adjustStock", () => {
  test("sayim duzeltmesi fark kadar hareket yazar; esik tek basina hareket yazmaz", async () => {
    await svc.setStockCell({ productId: productA, color: "Black", size: "S", quantity: 8, reason: "correction" });
    await svc.setStockCell({ productId: productA, color: "Black", size: "S", quantity: 6, reason: "correction" });
    await svc.setStockCell({ productId: productA, color: "Black", size: "S", threshold: 2 });
    const moves = await prisma.stockMovement.findMany({ orderBy: { createdAt: "asc" } });
    assert.deepEqual(moves.map((m) => [m.delta, m.reason]), [[8, "correction"], [-2, "correction"]]);
    const s = (await stock(productA, "Black", "S"))!;
    assert.deepEqual([s.quantity, s.threshold], [6, 2]);
  });
  test("hizli +/- ve tedarik teslimi", async () => {
    await svc.adjustStock({ productId: productA, color: "Black", size: "S", delta: 12, reason: "purchase" });
    await svc.adjustStock({ productId: productA, color: "Black", size: "S", delta: -1, reason: "manual" });
    assert.equal(await svc.adjustStock({ productId: productA, color: "Black", size: "S", delta: 0, reason: "manual" }), null);
    assert.equal((await stock(productA, "Black", "S"))!.quantity, 11);
    assert.equal(await prisma.stockMovement.count(), 2);
  });
});
