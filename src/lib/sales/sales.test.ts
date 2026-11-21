// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sales/sales.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { EtsyShopReceipt } from "@/lib/etsy/types";
import {
  breakdown,
  bucketKey,
  buildSeries,
  orderEconomics,
  resolveRange,
  summarize,
  type SaleLine,
  type SaleOrder,
} from "./aggregate";
import { unitCostCents, type CostProfile } from "./cost";
import { buildListingIndex, resolveTransaction, type ListingRef } from "./match";
import { countsAsSale, parseReceipt, parseSkuCode, parseVariations, priceToCents } from "./parse";
import { findUnsold } from "./unsold";
import { computeMinCreated } from "./window";

const DAY = 86_400_000;
const T0 = Date.parse("2026-11-10T12:00:00Z");

// Etsy v3 receipt'ine benzeyen sabit veri (alici ad/adres alanlari bilerek var; ayristirici bunlari okumamali)
export const RECEIPT_FIXTURE: EtsyShopReceipt = {
  receipt_id: 3456789012,
  created_timestamp: Math.floor(T0 / 1000),
  status: "Paid",
  is_paid: true,
  is_shipped: false,
  country_iso: "us",
  grandtotal: { amount: 4698, divisor: 100, currency_code: "USD" },
  subtotal: { amount: 4198, divisor: 100, currency_code: "USD" },
  total_shipping_cost: { amount: 500, divisor: 100, currency_code: "USD" },
  total_tax_cost: { amount: 0, divisor: 100, currency_code: "USD" },
  discount_amt: { amount: 200, divisor: 100, currency_code: "USD" },
  transactions: [
    {
      transaction_id: 5001,
      title: "Halloween Pumpkin Tee",
      listing_id: 111,
      quantity: 2,
      price: { amount: 2099, divisor: 100, currency_code: "USD" },
      sku: "HAL-0001-CCT",
      variations: [
        { formatted_name: "Size", formatted_value: "M" },
        { formatted_name: "Color", formatted_value: "Black" },
        { formatted_name: "Design", formatted_value: "Design 3" },
        { formatted_name: "Personalization", formatted_value: "Happy Halloween Ayse" },
      ],
    },
  ],
  // @ts-expect-error alici PII alanlari tipte yok; ayristirici okumamali
  name: "Jane Buyer",
  first_line: "1 Main St",
  buyer_email: "jane@example.com",
};

describe("parse", () => {
  test("fiyat ve SKU kodu", () => {
    assert.equal(priceToCents({ amount: 1999, divisor: 100, currency_code: "USD" }), 1999);
    assert.equal(priceToCents({ amount: 19, divisor: 1, currency_code: "USD" }), 1900);
    assert.equal(priceToCents(undefined), 0);
    assert.equal(parseSkuCode("HAL-0001-CCT"), "HAL-0001");
    assert.equal(parseSkuCode("hal-0012"), "HAL-0012");
    assert.equal(parseSkuCode("CHR-0001-CCT-2"), "CHR-0001");
    assert.equal(parseSkuCode("random-sku"), null);
    assert.equal(parseSkuCode(""), null);
  });

  test("varyasyonlar: beden/renk/tasarim/kisisellestirme, profil adi ipuclari", () => {
    const v = parseVariations(RECEIPT_FIXTURE.transactions[0].variations);
    assert.deepEqual(v, { size: "M", color: "Black", designNumber: 3, personalization: "Happy Halloween Ayse", named: [{ name: "Size", value: "M" }, { name: "Color", value: "Black" }] });
    const custom = parseVariations(
      [
        { formatted_name: "Beden", formatted_value: "XL" },
        { formatted_name: "Gövde Rengi", formatted_value: "Navy" },
        { formatted_name: "Your text", formatted_value: "Go Team" },
      ],
      { colorName: "Gövde Rengi" },
    );
    assert.deepEqual(custom, { size: "XL", color: "Navy", designNumber: null, personalization: "Your text: Go Team", named: [{ name: "Beden", value: "XL" }, { name: "Gövde Rengi", value: "Navy" }] });
    assert.deepEqual(parseVariations(undefined), { size: null, color: null, designNumber: null, personalization: null, named: [] });
  });

  test("receipt ayristirma: tutarlar, ulke, PII saklanmaz", () => {
    const parsed = parseReceipt(RECEIPT_FIXTURE);
    assert.ok(parsed);
    const { receipt, transactions } = parsed;
    assert.equal(receipt.receiptId, "3456789012");
    assert.equal(receipt.country, "US");
    assert.equal(receipt.shippingCents, 500);
    assert.equal(receipt.discountCents, 200);
    assert.equal(receipt.grandtotalCents, 4698);
    assert.equal(receipt.isShipped, false);
    assert.equal(transactions.length, 1);
    assert.equal(transactions[0].priceCents, 2099);
    assert.equal(transactions[0].quantity, 2);
    assert.equal(transactions[0].skuCode, "HAL-0001");
    assert.equal(transactions[0].designNumber, 3);
    const blob = JSON.stringify(parsed);
    for (const pii of ["Jane", "1 Main", "jane@example.com"]) assert.ok(!blob.includes(pii), pii);
  });

  test("eksik alanlar savunmaci; gecersiz receipt null", () => {
    assert.equal(parseReceipt({ receipt_id: 1 } as unknown as EtsyShopReceipt), null);
    const p = parseReceipt({ receipt_id: 2, created_timestamp: 1_700_000_000, transactions: [{ transaction_id: 9, listing_id: 5 }] } as unknown as EtsyShopReceipt);
    assert.ok(p);
    assert.equal(p.transactions[0].quantity, 1);
    assert.equal(p.transactions[0].priceCents, 0);
    assert.equal(p.receipt.isPaid, true);
  });

  test("satis sayilma: iptal/iade/odenmemis haric", () => {
    assert.equal(countsAsSale({ status: "Paid", isPaid: true }), true);
    assert.equal(countsAsSale({ status: "Completed", isPaid: true }), true);
    assert.equal(countsAsSale({ status: "Canceled", isPaid: true }), false);
    assert.equal(countsAsSale({ status: "Fully Refunded", isPaid: true }), false);
    assert.equal(countsAsSale({ status: "Open", isPaid: false }), false);
  });
});

const listing = (o: Partial<ListingRef> & { id: string }): ListingRef => ({
  etsyListingId: null,
  sku: null,
  skuCode: null,
  title: o.id,
  state: "active",
  sectionName: null,
  profileId: null,
  profileName: null,
  startedAt: new Date(T0 - 100 * DAY),
  ...o,
});

describe("match", () => {
  const listings = [
    listing({ id: "a", etsyListingId: "111", sku: "HAL-0001-CCT", skuCode: "HAL-0001", sectionName: "Halloween", profileId: "p1", profileName: "Tee" }),
    listing({ id: "b", etsyListingId: "222", sku: "CHR-0002-CCT", skuCode: "CHR-0002", sectionName: "Christmas", profileId: "p1", profileName: "Tee" }),
    listing({ id: "c", etsyListingId: null, sku: "OLD-9" }),
  ];
  const idx = buildListingIndex(listings, [{ code: "HAL", name: "Halloween" }, { code: "VAL", name: "Valentine" }]);

  test("once Etsy listing_id", () => {
    const r = resolveTransaction(idx, { etsyListingId: "111", sku: "WHATEVER" });
    assert.equal(r.listing?.id, "a");
    assert.equal(r.by, "etsyListingId");
    assert.equal(r.sectionName, "Halloween");
    assert.equal(r.profileName, "Tee");
    assert.equal(r.skuCode, "HAL-0001");
  });
  test("yoksa Listing.sku (buyuk/kucuk harfsiz)", () => {
    const r = resolveTransaction(idx, { etsyListingId: "999", sku: "old-9" });
    assert.equal(r.listing?.id, "c");
    assert.equal(r.by, "sku");
  });
  test("eslesme yok: SKU onekinden bolum bulunur, profil bilinmez", () => {
    const r = resolveTransaction(idx, { etsyListingId: "999", sku: "VAL-0007-CCT" });
    assert.equal(r.listing, null);
    assert.equal(r.skuCode, "VAL-0007");
    assert.equal(r.sectionName, "Valentine");
    assert.equal(r.profileName, null);
    const none = resolveTransaction(idx, { etsyListingId: "999", sku: "" });
    assert.equal(none.skuCode, null);
    assert.equal(none.sectionName, null);
  });
});

const profile: CostProfile = {
  price: 2000,
  baseCostCents: 800,
  sizes: [
    { value: "S", priceCents: null, costCents: null },
    { value: "XL", priceCents: null, costCents: 1000 },
  ],
  colors: [{ value: "Black", shade: "dark" }],
  cellOverrides: [],
  priceVaryOn: "size",
  sizeGroupPrices: [],
  sizeName: "Size",
  colorName: "Color",
};

describe("cost", () => {
  test("beden maliyeti > baz; buyuk/kucuk harf; bilinmeyen beden baza duser; profil yok null", () => {
    assert.equal(unitCostCents(profile, "XL", "Black"), 1000);
    assert.equal(unitCostCents(profile, "xl", "black"), 1000);
    assert.equal(unitCostCents(profile, "S", "Black"), 800);
    assert.equal(unitCostCents(profile, null, null), 800);
    assert.equal(unitCostCents(null, "S", "Black"), null);
    assert.equal(unitCostCents({ ...profile, baseCostCents: null }, "S", "Black"), null);
  });
});

const line = (o: Partial<SaleLine> = {}): SaleLine => ({
  transactionId: "t",
  quantity: 1,
  priceCents: 2000,
  sku: "HAL-0001-CCT",
  skuCode: "HAL-0001",
  designNumber: null,
  sectionName: "Halloween",
  profileName: "Tee",
  color: "Black",
  size: "M",
  unitCostCents: 800,
  ...o,
});
const order = (receiptId: string, at: number, lines: SaleLine[], extra: Partial<SaleOrder> = {}): SaleOrder => ({
  receiptId,
  at,
  shippingCents: 0,
  discountCents: 0,
  lines,
  ...extra,
});

describe("aggregate", () => {
  test("siparis ekonomisi: ucret = islem + odeme + sabit + kalem basina ilan ucreti", () => {
    // 2 x 20.00 = 40.00, kargo 5.00, indirim 2.00 -> gelir 43.00
    const e = orderEconomics(order("r", T0, [line({ quantity: 2 })], { shippingCents: 500, discountCents: 200 }), {
      listingFeeCents: 20,
      transactionRate: 0.065,
      paymentRate: 0.03,
      paymentFixedCents: 25,
      offsiteAdsRate: 0,
    });
    assert.equal(e.items, 2);
    assert.equal(e.revenueCents, 4300);
    // islem 279.5->280 (Math.round(279.5)=280), odeme round(129)=129+25, ilan 20*2=40
    assert.equal(e.feesCents, Math.round(4300 * 0.065) + Math.round(4300 * 0.03) + 25 + 40);
    assert.equal(e.costCents, 1600);
    assert.equal(e.unknownCostItems, 0);
  });

  test("bilinmeyen maliyet isaretlenir ve kar maliyetsiz hesaplanir", () => {
    const t = summarize([order("r", T0, [line({ unitCostCents: null, quantity: 3 })])]);
    assert.equal(t.unknownCostItems, 3);
    assert.equal(t.costCents, 0);
    assert.equal(t.profitCents, t.revenueCents - t.feesCents);
  });

  test("toplamlar", () => {
    const t = summarize([order("a", T0, [line()]), order("b", T0, [line({ quantity: 2 }), line({ priceCents: 3000 })])]);
    assert.equal(t.orders, 2);
    assert.equal(t.items, 4);
    assert.equal(t.revenueCents, 2000 + 4000 + 3000);
  });

  test("donem anahtarlari: gun / hafta (Pazartesi) / ay", () => {
    const wed = Date.parse("2026-11-11T10:00:00Z"); // Carsamba
    assert.equal(bucketKey(wed, "day"), "2026-11-11");
    assert.equal(bucketKey(wed, "week"), "2026-11-09");
    assert.equal(bucketKey(Date.parse("2026-11-15T23:00:00Z"), "week"), "2026-11-09"); // Pazar
    assert.equal(bucketKey(Date.parse("2026-11-16T00:00:00Z"), "week"), "2026-11-16");
    assert.equal(bucketKey(wed, "month"), "2026-11");
  });

  test("seri: bos donemler dahil, aralik disi atlanir", () => {
    const range = resolveRange({ range: "7" }, T0);
    const series = buildSeries([order("a", T0, [line()]), order("old", T0 - 30 * DAY, [line()])], range, "day");
    assert.equal(series.length, 7);
    assert.equal(series.reduce((s, p) => s + p.orders, 0), 1);
    assert.equal(series[6].key, "2026-11-10");
    assert.equal(series[6].orders, 1);
    const monthly = buildSeries([order("a", T0, [line()])], resolveRange({ range: "90" }, T0), "month");
    assert.deepEqual(monthly.map((p) => p.key), ["2026-08", "2026-09", "2026-10", "2026-11"]);
    const weekly = buildSeries([], range, "week");
    assert.ok(weekly.length === 2 || weekly.length === 1);
  });

  test("aralik cozumleme: preset, ozel, gecersiz, ters", () => {
    const p = resolveRange({ range: "30" }, T0);
    assert.equal(p.days, 30);
    assert.equal(p.toMs - p.fromMs, 30 * DAY);
    assert.equal(resolveRange({ range: "bogus" }, T0).days, 30);
    const c = resolveRange({ range: "custom", from: "2026-11-01", to: "2026-11-05" }, T0);
    assert.equal(c.days, 5);
    assert.equal(c.preset, null);
    assert.equal(resolveRange({ range: "custom", from: "2026-11-05", to: "2026-11-01" }, T0).days, 5);
    assert.equal(resolveRange({ range: "custom", from: "x", to: "2026-11-01" }, T0).preset, 30);
    assert.equal(resolveRange({ range: "custom", from: "2026-02-31", to: "2026-03-01" }, T0).preset, 30);
  });

  test("kirilim: SKU, tasarim, bolum, profil, renk, beden; siralama; bilinmeyen", () => {
    const orders = [
      order("a", T0, [line({ designNumber: 1, quantity: 3, priceCents: 1000 }), line({ designNumber: 2, quantity: 1, priceCents: 5000, color: "White", size: "L" })]),
      order("b", T0, [line({ designNumber: 1, quantity: 1, priceCents: 1000 }), line({ skuCode: null, sku: "", sectionName: null, profileName: null, color: null, size: null })]),
    ];
    const byDesign = breakdown(orders, "design", "quantity");
    assert.deepEqual(byDesign.map((r) => [r.key, r.quantity, r.revenueCents, r.orders]), [
      ["HAL-0001 #1", 4, 4000, 2],
      ["HAL-0001 #2", 1, 5000, 1],
      ["Bilinmiyor", 1, 2000, 1],
    ]);
    assert.equal(breakdown(orders, "design", "revenue")[0].key, "HAL-0001 #2");
    assert.equal(breakdown(orders, "sku")[0].key, "HAL-0001");
    assert.ok(breakdown(orders, "section").some((r) => r.key === "Bilinmiyor"));
    assert.deepEqual(breakdown(orders, "color").map((r) => r.key).sort(), ["Black", "Bilinmiyor", "White"].sort());
    assert.ok(breakdown(orders, "size").length === 3);
    assert.equal(breakdown(orders, "profile")[0].key, "Tee");
  });
});

describe("unsold", () => {
  const listings = [
    listing({ id: "sold", skuCode: "HAL-0001", startedAt: new Date(T0 - 200 * DAY) }),
    listing({ id: "u1", skuCode: "HAL-0002", startedAt: new Date(T0 - 120 * DAY), title: "Old" }),
    listing({ id: "u2", skuCode: "HAL-0002", startedAt: new Date(T0 - 10 * DAY), title: "New" }),
    listing({ id: "inactive", skuCode: "HAL-0003", state: "inactive" }),
    listing({ id: "draft", skuCode: "HAL-0004", state: "draft" }),
    listing({ id: "nosku", skuCode: null, startedAt: new Date(T0 - 50 * DAY) }),
  ];
  const r = findUnsold({ listings, soldListingIds: new Set(["sold"]), soldSkuCodes: new Set(["HAL-0001"]), nowMs: T0 });

  test("yalniz aktif ve satmayan ilanlar, en eski ustte", () => {
    assert.deepEqual(r.listings.map((l) => [l.id, l.ageDays]), [["u1", 120], ["nosku", 50], ["u2", 10]]);
  });
  test("satmayan SKU'lar: sayi ve en eski yas", () => {
    assert.deepEqual(r.skus.map((s) => [s.skuCode, s.listingCount, s.ageDays]), [["HAL-0002", 2, 120]]);
  });
});

describe("senkron penceresi", () => {
  const now = T0;
  test("ilk senkron: 365 gun", () => {
    assert.equal(computeMinCreated({ lastReceiptAt: null, oldestOpenAt: null, nowMs: now }), Math.floor((now - 365 * DAY) / 1000));
  });
  test("artimli: son siparis - 2 gun", () => {
    const last = new Date(now - 3 * DAY);
    assert.equal(computeMinCreated({ lastReceiptAt: last, oldestOpenAt: null, nowMs: now }), Math.floor((last.getTime() - 2 * DAY) / 1000));
  });
  test("eski acik siparis penceresi geriye uzatir, 365 gunu asmaz", () => {
    const last = new Date(now - 1 * DAY);
    const open = new Date(now - 20 * DAY);
    assert.equal(computeMinCreated({ lastReceiptAt: last, oldestOpenAt: open, nowMs: now }), Math.floor((open.getTime() - DAY) / 1000));
    const ancient = new Date(now - 800 * DAY);
    assert.equal(computeMinCreated({ lastReceiptAt: last, oldestOpenAt: ancient, nowMs: now }), Math.floor((now - 365 * DAY) / 1000));
  });
});
