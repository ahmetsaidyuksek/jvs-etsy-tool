// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sales/sales.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_FEE_CONFIG } from "@/lib/profiles/fees";
import { matchListing, parseAdsPaste, parseNumber } from "./ads-parse";
import { axisOf, buildReport, lineProfit, marginPct, prorate, type SaleLine } from "./profit";

const order = { itemsGrossCents: 5000, shippingCents: 0, taxCents: 400, discountCents: 500, refundCents: 0, itemCount: 2 };
const L = (p: Partial<SaleLine>): SaleLine => ({
  orderId: "o1",
  createdAt: new Date("2026-11-10T12:00:00Z"),
  etsyListingId: "111",
  title: "Retro Mama Tee",
  quantity: 1,
  priceCents: 2500,
  shippingCents: 499,
  variations: [
    { name: "Style", value: "T-Shirt" },
    { name: "Size", value: "M" },
    { name: "Primary color", value: "Black" },
  ],
  order,
  unitCostCents: 900,
  ...p,
});

test("kalem kari: indirim payi, kargo, Etsy ucretleri, maliyet", () => {
  const x = lineProfit(L({}), DEFAULT_FEE_CONFIG);
  // ciro = 2500 - 250 + 499 = 2749; vergi payi 200
  assert.equal(x.revenueCents, 2749);
  // ucret = 20 + 0.065*2749 + 0.03*(2749+200) + 25*0.5 = 20 + 178.685 + 88.47 + 12.5 = 299.655 -> 300
  assert.equal(x.feesCents, 300);
  assert.equal(x.costCents, 900);
  assert.equal(x.profitCents, 2749 - 300 - 900);
  assert.equal(lineProfit(L({ unitCostCents: null }), DEFAULT_FEE_CONFIG).costKnown, false);
});

test("rapor: ilan, eksen kirilimi, Ads dusulur, ROAS, gunluk seri", () => {
  const lines = [L({}), L({ orderId: "o2", quantity: 2, variations: [{ name: "Style", value: "Sweatshirt" }, { name: "Size", value: "L" }, { name: "Color", value: "White" }], etsyListingId: "222", title: "Retro Mama Sweat", createdAt: new Date("2026-11-12T08:00:00Z") })];
  const rep = buildReport(lines, [{ etsyListingId: "111", title: "Retro Mama Tee", spendCents: 1000, revenueCents: 5000, clicks: 10, views: 300, orders: 2 }, { etsyListingId: null, title: "Unsold listing title here", spendCents: 200, revenueCents: 0, clicks: 2, views: 50, orders: 0 }], DEFAULT_FEE_CONFIG, { from: new Date("2026-11-10T00:00:00Z"), to: new Date("2026-11-12T00:00:00Z") });
  assert.equal(rep.totals.orders, 2);
  assert.equal(rep.totals.units, 3);
  assert.equal(rep.totals.adsCents, 1200);
  const tee = rep.listings.find((r) => r.etsyListingId === "111")!;
  assert.equal(tee.adsCents, 1000);
  assert.equal(tee.roas, 5);
  assert.ok(rep.listings.some((r) => r.title === "Unsold listing title here" && r.profitCents === -200));
  assert.deepEqual(rep.style.map((s) => s.key).sort(), ["Sweatshirt", "T-Shirt"]);
  assert.deepEqual(rep.color.map((s) => s.key).sort(), ["Black", "White"]);
  assert.equal(rep.days.length, 3);
  assert.equal(rep.days[1].revenueCents, 0);
  assert.ok(marginPct(rep.totals) < 100);
  assert.equal(axisOf("Primary color"), "color");
  assert.equal(axisOf("Beden"), "size");
});

test("Ads donemi orantilanir", () => {
  const p = { start: new Date("2026-11-01T00:00:00Z"), end: new Date("2026-11-30T00:00:00Z") };
  assert.equal(prorate(3000, p, { from: new Date("2026-11-01T00:00:00Z"), to: new Date("2026-11-30T00:00:00Z") }), 3000);
  assert.equal(prorate(3000, p, { from: new Date("2026-11-11T00:00:00Z"), to: new Date("2026-11-20T00:00:00Z") }), 1000);
  assert.equal(prorate(3000, p, { from: new Date("2026-12-01T00:00:00Z"), to: new Date("2026-12-31T00:00:00Z") }), 0);
});

test("Ads tablosu yapistirma: TSV baslik, para bicimleri, toplam satiri, kimlik ve baslik esleme", () => {
  assert.equal(parseNumber("$1,234.56"), 1234.56);
  assert.equal(parseNumber("1.234,56 $"), 1234.56);
  const tsv = ["Listing\tViews\tClicks\tClick rate\tOrders\tRevenue\tSpend\tROAS", "Retro Mama Shirt, Mothers Day Gift https://www.etsy.com/listing/1234567890/x\t1,200\t35\t2.9%\t3\t$75.00\t$12.40\t6.05", "Total\t1,200\t35\t\t3\t$75.00\t$12.40\t"].join("\n");
  const r = parseAdsPaste(tsv);
  assert.equal(r.error, null);
  assert.equal(r.skipped, 1);
  assert.deepEqual(r.rows[0], { title: "Retro Mama Shirt, Mothers Day Gift https://www.etsy.com/listing/1234567890/x", etsyListingId: "1234567890", views: 1200, clicks: 35, orders: 3, revenueCents: 7500, spendCents: 1240 });
  const csv = 'İlan;Görüntülenme;Tıklama;Sipariş;Gelir;Harcama\n"Dog Mom Tee";10;1;0;0;1,50';
  assert.equal(parseAdsPaste(csv).rows[0].spendCents, 150);
  assert.equal(parseAdsPaste("sadece metin").error, "empty");
  const c = [{ etsyListingId: "1", title: "Retro Mama Shirt, Mothers Day Gift for Mom" }, { etsyListingId: "2", title: "Dog Mom Tee" }];
  assert.equal(matchListing("Retro Mama Shirt, Mothers Day Gift…", c), "1");
  assert.equal(matchListing("dog mom tee", c), "2");
  assert.equal(matchListing("Bilinmeyen", c), null);
});

test("gercek siparis bicimi: Etsy subtotal indirimden sonra; kargo siparisten; kismi iade; Model/Beden degeri ayrilir", async () => {
  const { splitVariations } = await import("./profit");
  const base = { itemsGrossCents: 4500, shippingCents: 599, taxCents: 235, discountCents: 2250, refundCents: 0, itemCount: 1 };
  const x = lineProfit(L({ priceCents: 4500, shippingCents: 0, order: base, unitCostCents: null }), DEFAULT_FEE_CONFIG);
  assert.equal(x.revenueCents, 4500 - 2250 + 599);
  const y = lineProfit(L({ priceCents: 4500, shippingCents: 0, order: { ...base, refundCents: 1000 }, unitCostCents: null }), DEFAULT_FEE_CONFIG);
  assert.equal(y.revenueCents, 4500 - 2250 + 599 - 1000);
  assert.deepEqual(splitVariations([{ name: "SIZE", value: "UnisexSweatshirt/2XL" }, { name: "COLOR", value: "Black" }]), [
    { name: "Style", value: "UnisexSweatshirt" },
    { name: "SIZE", value: "2XL" },
    { name: "COLOR", value: "Black" },
  ]);
  assert.deepEqual(splitVariations([{ name: "Style", value: "Tee" }, { name: "Size", value: "S/M" }]).length, 2);
});
