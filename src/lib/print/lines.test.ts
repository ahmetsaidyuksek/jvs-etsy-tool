// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/print/lines.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { filterLines, groupByReceipt, parsePrintFilters, sortFiles, uniqueNames, zipEntryName, type PrintLine } from "./lines";

const line = (over: Partial<PrintLine>): PrintLine => ({
  transactionId: "t1",
  receiptId: "100",
  lineNo: 1,
  createdAt: new Date("2026-11-10T10:00:00Z"),
  shipBy: null,
  sku: "HAL-0001-CCT",
  skuCode: "HAL-0001",
  designNumber: 2,
  sectionName: "Halloween",
  profileName: "Tee",
  color: "Black",
  size: "Short Sleeve / M",
  quantity: 1,
  personalization: null,
  printed: false,
  blank: { ok: true, productId: "p1", productName: "CC 1717", color: "Black", size: "M", stockQty: 5, threshold: 0 },
  files: [],
  ...over,
});

describe("zipEntryName", () => {
  test("<siparis>-<kalem> <SKU>-<tasarim> <rol> <renk> <beden>.png", () => {
    const l = line({});
    assert.equal(zipEntryName(l, { id: "f", role: "front", mimeType: "image/png" }), "100-1 HAL-0001-2 front Black Short Sleeve - M.png");
    assert.equal(zipEntryName(l, { id: "f", role: "back", mimeType: "image/png" }), "100-1 HAL-0001-2 arka Black Short Sleeve - M.png");
  });
  test("yasak karakterler temizlenir, jpeg uzantisi", () => {
    const n = zipEntryName(line({ color: 'Ice "Blue"/Gray' }), { id: "f", role: "sleeve", mimeType: "image/jpeg" });
    assert.ok(!/[\\/:*?"<>|]/.test(n.replace(/\.jpg$/, "")), n);
    assert.ok(n.endsWith(".jpg"));
  });
  test("uniqueNames cakismalari ayirir", () => {
    assert.deepEqual(uniqueNames(["a.png", "A.png", "b.png"]), ["a.png", "A (2).png", "b.png"]);
  });
});

describe("filtre ve gruplama", () => {
  const a = line({ transactionId: "a", receiptId: "200", lineNo: 2 });
  const b = line({ transactionId: "b", receiptId: "200", lineNo: 1 });
  const c = line({ transactionId: "c", receiptId: "100", createdAt: new Date("2026-11-01T00:00:00Z"), sectionName: "Xmas", printed: true, blank: { ok: false, reason: "no-rule" } });
  const all = [a, b, c];

  test("gruplar siparise gore en eskiden yeniye, kalemler sirayla", () => {
    const g = groupByReceipt(all);
    assert.deepEqual(g.map((x) => x.receiptId), ["100", "200"]);
    assert.deepEqual(g[1].lines.map((x) => x.transactionId), ["b", "a"]);
  });
  test("varsayilan basilmislari gizler", () => {
    assert.deepEqual(filterLines(all, parsePrintFilters(() => undefined)).map((x) => x.transactionId), ["a", "b"]);
    assert.equal(filterLines(all, parsePrintFilters((k) => (k === "show" ? "all" : undefined))).length, 3);
  });
  test("tarih, bolum ve urun filtreleri", () => {
    const f = (o: Record<string, string>) => filterLines(all, parsePrintFilters((k) => (k === "show" ? "all" : o[k]))).map((x) => x.transactionId);
    assert.deepEqual(f({ from: "2026-11-05" }), ["a", "b"]);
    assert.deepEqual(f({ to: "2026-11-05" }), ["c"]);
    assert.deepEqual(f({ section: "Xmas" }), ["c"]);
    assert.deepEqual(f({ product: "p1" }), ["a", "b"]);
    assert.deepEqual(f({ from: "garbage" }), ["a", "b", "c"]);
  });
  test("sortFiles on yuz basta", () => {
    assert.deepEqual(sortFiles([{ role: "back" }, { role: "front" }, { role: "x" }]).map((f) => f.role), ["front", "back", "x"]);
  });
});

describe("groupByReceipt kargo tarihi sirasi", () => {
  test("kargo tarihi en yakin once, tarihsiz sonda, esitlikte eskiden yeniye", () => {
    const a = line({ transactionId: "a", receiptId: "1", createdAt: new Date("2026-11-01T00:00:00Z"), shipBy: null });
    const b = line({ transactionId: "b", receiptId: "2", createdAt: new Date("2026-11-05T00:00:00Z"), shipBy: new Date("2026-11-20T00:00:00Z") });
    const c = line({ transactionId: "c", receiptId: "3", createdAt: new Date("2026-11-06T00:00:00Z"), shipBy: new Date("2026-11-18T00:00:00Z") });
    const d = line({ transactionId: "d", receiptId: "4", createdAt: new Date("2026-11-02T00:00:00Z"), shipBy: new Date("2026-11-20T00:00:00Z") });
    assert.deepEqual(groupByReceipt([a, b, c, d]).map((g) => g.receiptId), ["3", "4", "2", "1"]);
  });
});
