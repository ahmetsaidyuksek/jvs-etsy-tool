// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/stock/needs.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import ExcelJS from "exceljs";
import { buildSupplierWorkbook } from "./export";
import { aggregateNeeds, isLowStock, supplierRows } from "./needs";

const stocks = [
  { productId: "a", color: "Black", size: "M", quantity: 3, threshold: 2 },
  { productId: "a", color: "White", size: "M", quantity: 10, threshold: 0 },
  { productId: "b", color: "Black", size: "S", quantity: -1, threshold: 0 },
];

describe("aggregateNeeds", () => {
  const lines = [
    { productId: "a", color: "black", size: "m", quantity: 2 },
    { productId: "a", color: "Black", size: "M", quantity: 3 },
    { productId: "a", color: "White", size: "M", quantity: 1 },
    { productId: "b", color: "Red", size: "L", quantity: 4 },
  ];
  const needs = aggregateNeeds(lines, stocks);
  const get = (p: string, c: string, s: string) => needs.find((n) => n.productId === p && n.color.toLowerCase() === c.toLowerCase() && n.size === s);

  test("buyuk/kucuk harf duyarsiz toplar ve stoka baglar", () => {
    assert.equal(needs.length, 3);
    const n = get("a", "Black", "M")!;
    assert.deepEqual([n.needed, n.inStock, n.threshold, n.missing, n.toOrder], [5, 3, 2, 2, 4]);
  });
  test("stok yeterliyse eksik 0 ve esik tamponu yoksa siparis 0", () => {
    const n = get("a", "White", "M")!;
    assert.deepEqual([n.missing, n.toOrder], [0, 0]);
  });
  test("stok kaydi olmayan kombinasyon 0 sayilir", () => {
    const n = get("b", "Red", "L")!;
    assert.deepEqual([n.inStock, n.missing, n.toOrder], [0, 4, 4]);
  });
  test("negatif stok eksigi buyutur", () => {
    const [n] = aggregateNeeds([{ productId: "b", color: "Black", size: "S", quantity: 2 }], stocks);
    assert.deepEqual([n.inStock, n.missing, n.toOrder], [-1, 3, 3]);
  });
});

describe("supplierRows + Excel", () => {
  const needs = aggregateNeeds(
    [
      { productId: "a", color: "Black", size: "M", quantity: 5 },
      { productId: "a", color: "White", size: "M", quantity: 1 },
    ],
    stocks,
  );
  const rows = supplierRows(needs, [{ id: "a", name: "Comfort Colors 1717", supplierCode: "CC-1717" }]);

  test("yalnizca siparis edilecekler; urun adi ve kodu ile", () => {
    assert.deepEqual(rows, [{ product: "Comfort Colors 1717", supplierCode: "CC-1717", color: "Black", size: "M", needed: 5, inStock: 3, toOrder: 4 }]);
  });
  test("xlsx tamponu baslik ve satirlari icerir", async () => {
    const buf = await buildSupplierWorkbook(rows, { sheet: "Supplier order", product: "Product", supplierCode: "Code", color: "Color", size: "Size", needed: "Needed", inStock: "In stock", toOrder: "To order" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Supplier order")!;
    assert.deepEqual((ws.getRow(1).values as unknown[]).slice(1), ["Product", "Code", "Color", "Size", "Needed", "In stock", "To order"]);
    assert.deepEqual((ws.getRow(2).values as unknown[]).slice(1), ["Comfort Colors 1717", "CC-1717", "Black", "M", 5, 3, 4]);
    assert.equal(ws.rowCount, 2);
  });
});

test("isLowStock", () => {
  assert.equal(isLowStock({ quantity: 2, threshold: 2 }), true);
  assert.equal(isLowStock({ quantity: 3, threshold: 2 }), false);
  assert.equal(isLowStock({ quantity: -1, threshold: 0 }), true);
});
