// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sales/ship-by.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyShipBy, compareShipBy, countShipUrgent, daysUntilShip, istanbulDay } from "./ship-by";
import { parseReceipt } from "./parse";

test("Istanbul gunu: UTC gece yarisindan once bile ertesi gun olabilir", () => {
  assert.equal(istanbulDay(new Date("2026-11-24T21:30:00Z")), "2026-11-25");
  assert.equal(istanbulDay(new Date("2026-11-24T20:59:00Z")), "2026-11-24");
});

test("siniflandirma: gecmis/bugun/yarin/sonra/yok", () => {
  const now = new Date("2026-11-24T10:00:00Z");
  assert.equal(classifyShipBy(new Date("2026-11-23T10:00:00Z"), now), "overdue");
  assert.equal(classifyShipBy(new Date("2026-11-24T23:00:00Z"), now), "tomorrow"); // Istanbul'da 25'i
  assert.equal(classifyShipBy(new Date("2026-11-24T05:00:00Z"), now), "today");
  assert.equal(classifyShipBy(new Date("2026-11-25T10:00:00Z"), now), "tomorrow");
  assert.equal(classifyShipBy(new Date("2026-11-26T10:00:00Z"), now), "later");
  assert.equal(classifyShipBy(null, now), "none");
  assert.equal(classifyShipBy(new Date("x"), now), "none");
});

test("gun bugun icinde ayni gun: saat farki gecikme sayilmaz", () => {
  const now = new Date("2026-11-24T18:00:00Z"); // Istanbul 21:00
  assert.equal(classifyShipBy(new Date("2026-11-24T00:30:00Z"), now), "today");
  assert.equal(daysUntilShip(new Date("2026-11-21T12:00:00Z"), now), -3);
  assert.equal(daysUntilShip(null, now), null);
});

test("siralama: en erken once, bos tarih sonda", () => {
  const a = new Date("2026-11-20T00:00:00Z");
  const b = new Date("2026-11-22T00:00:00Z");
  const sorted = [null, b, a].sort(compareShipBy);
  assert.deepEqual(sorted, [a, b, null]);
});

test("gelen kutusu sayaci", () => {
  const now = new Date("2026-11-24T10:00:00Z");
  const r = countShipUrgent(
    [{ shipBy: new Date("2026-11-20T00:00:00Z") }, { shipBy: new Date("2026-11-24T12:00:00Z") }, { shipBy: new Date("2026-11-25T12:00:00Z") }, { shipBy: new Date("2026-12-01T00:00:00Z") }, { shipBy: null }],
    now,
  );
  assert.deepEqual(r, { overdue: 1, soon: 2 });
});

test("parseReceipt: shipBy kalemlerin en erken expected_ship_date'i", () => {
  const base = { receipt_id: 1, created_timestamp: 1_700_000_000, grandtotal: { amount: 1000, divisor: 100, currency_code: "USD" } };
  const tx = (id: number, ship?: number | null) => ({ transaction_id: id, listing_id: 9, title: "t", quantity: 1, price: { amount: 100, divisor: 100, currency_code: "USD" }, expected_ship_date: ship });
  const r = parseReceipt({ ...base, transactions: [tx(1, 1_700_500_000), tx(2, 1_700_300_000), tx(3, null)] })!;
  assert.equal(r.receipt.shipBy?.getTime(), 1_700_300_000_000);
  assert.equal(parseReceipt({ ...base, transactions: [tx(1)] })!.receipt.shipBy, null);
});
