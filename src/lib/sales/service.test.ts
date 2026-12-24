// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sales/service.test.ts
// Gecici SQLite; Etsy'ye cikilmaz (siparisler dogrudan yazilir).
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

type Db = typeof import("@/lib/db").prisma;
let scratch: ScratchDb;
let prisma: Db;
let svc: typeof import("./service");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma } = await import("@/lib/db"));
  svc = await import("./service");
});
after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

test("rapor: maliyet profil kombinasyonundan, iptal haric, Ads ilanla eslenir ve orantilanir", async () => {
  const profile = await prisma.listingProfile.create({
    data: {
      name: "P",
      description: "d",
      price: 2500,
      variationsJson: JSON.stringify({
        variations: [
          { name: "Size", isColor: false, values: [{ value: "S" }, { value: "M", costCents: 800 }] },
          { name: "Color", isColor: true, values: [{ value: "Black", shade: "dark" }] },
        ],
        priceMode: "none",
        combos: [{ keys: ["S", "Black"], priceCents: null, costCents: 700 }],
      }),
    },
  });
  await prisma.listing.create({ data: { title: "Retro Mama Shirt Mothers Day Gift", description: "", price: 2500, etsyListingId: "111", profileId: profile.id, sku: "A-1" } });
  const mk = async (id: string, day: string, status: string, size: string) =>
    prisma.saleOrder.create({
      data: {
        id,
        createdAt: new Date(`${day}T10:00:00Z`),
        status,
        subtotalCents: 2500,
        totalCents: 2500,
        items: { create: [{ id: `t${id}`, etsyListingId: "111", title: "Retro Mama Shirt Mothers Day Gift", quantity: 1, priceCents: 2500, shippingCents: 0, variations: JSON.stringify([{ name: "Size", value: size }, { name: "Primary color", value: "Black" }]) }] },
      },
    });
  await mk("o1", "2026-11-05", "Paid", "S");
  await mk("o2", "2026-11-06", "Paid", "M");
  await mk("o3", "2026-11-06", "Canceled", "M");
  const imp = await svc.saveAdsImport(new Date("2026-11-01T00:00:00Z"), new Date("2026-11-30T00:00:00Z"), [
    { title: "Retro Mama Shirt Mothers Day", etsyListingId: null, views: 100, clicks: 5, orders: 1, revenueCents: 2500, spendCents: 3000 },
  ]);
  assert.equal(imp.matched, 1);
  const page = await svc.getSalesPage(new Date("2026-11-01T00:00:00Z"), new Date("2026-11-10T00:00:00Z"));
  const t = page.report.totals;
  assert.equal(t.orders, 2);
  assert.equal(t.costCents, 700 + 800);
  assert.equal(t.unknownCost, 0);
  assert.equal(t.adsCents, 1000); // 30 gunluk 30$ -> 10 gun 10$
  const row = page.report.listings[0];
  assert.equal(row.etsyListingId, "111");
  assert.equal(row.units, 2);
  assert.deepEqual(page.report.size.map((s) => s.key).sort(), ["M", "S"]);
  assert.equal((await svc.listAdsImports()).length, 1);
  assert.equal(await svc.deleteAdsImport(new Date("2026-11-01T00:00:00Z"), new Date("2026-11-30T00:00:00Z")), 1);
});
