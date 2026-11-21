import assert from "node:assert/strict";
import { test } from "node:test";
import { addRows, emptySnapshot, rowsOf } from "./model";
import { emptyRestoreState, resolveRestore } from "./resolve";

test("numarası yeni bir SKU'ya verilmiş SKU, bölümün ilk boş numarasıyla geri yüklenir", () => {
  const sk = emptySnapshot();
  addRows(sk, "Sku", [{ id: "k7", sectionId: "s1", code: "CHR-0007", displayName: "CHR-0007", number: 7 }]);
  addRows(sk, "SkuFile", [{ id: "f1", skuId: "k7", fileName: "CHR-0007 - 1.png" }]);
  addRows(sk, "GeneratedMockup", [{ id: "m1", skuId: "k7", profileId: "p", fileName: "CHR-0007 - 1 - Black.jpg" }]);
  addRows(sk, "Listing", [
    { id: "l1", skuId: "k7", origin: "app", sku: "CHR-0007-CC1", title: "T" },
    { id: "l2", skuId: "k7", origin: "imported", sku: "CHR-0007-OLD", title: "I" },
  ]);

  const st = emptyRestoreState();
  st.sectionIds.add("s1");
  st.profileIds.add("p");
  st.sectionCodeById.s1 = "CHR";
  // 1-11 dolu (7 yeni bir tasarıma verildi), 12 boş
  st.sectionSkuNumbers.s1 = Array.from({ length: 11 }, (_, i) => i + 1);
  st.skuNumberKeys.add("s1:7");
  st.skuCodes.add("CHR-0007");

  const r = resolveRestore("sku", sk, st, new Set());
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const sku = rowsOf(r.snapshot, "Sku")[0];
  assert.equal(sku.number, 12);
  assert.equal(sku.code, "CHR-0012");
  assert.equal(sku.displayName, "CHR-0012");
  assert.equal(rowsOf(r.snapshot, "SkuFile")[0].fileName, "CHR-0012 - 1.png");
  assert.equal(rowsOf(r.snapshot, "GeneratedMockup")[0].fileName, "CHR-0012 - 1 - Black.jpg");
  const listings = rowsOf(r.snapshot, "Listing");
  assert.equal(listings.find((l) => l.id === "l1")?.sku, "CHR-0012-CC1");
  assert.equal(listings.find((l) => l.id === "l2")?.sku, "CHR-0007-OLD"); // içe aktarılan ilan değişmez
  assert.match(r.warnings.join(" "), /CHR-0012 olarak geri yüklendi/);
});

test("numara boşsa SKU aynı numara ve kodla geri yüklenir", () => {
  const sk = emptySnapshot();
  addRows(sk, "Sku", [{ id: "k7", sectionId: "s1", code: "CHR-0007", displayName: "CHR-0007", number: 7 }]);
  const st = emptyRestoreState();
  st.sectionIds.add("s1");
  st.sectionCodeById.s1 = "CHR";
  st.sectionSkuNumbers.s1 = [1, 2, 3, 4, 5, 6, 8];
  const r = resolveRestore("sku", sk, st, new Set());
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(rowsOf(r.snapshot, "Sku")[0].code, "CHR-0007");
    assert.equal(r.warnings.length, 0);
  }
});

test("aynı geri yüklemede iki SKU aynı boş numarayı almaz", () => {
  const sk = emptySnapshot();
  addRows(sk, "Sku", [
    { id: "a", sectionId: "s1", code: "CHR-0002", displayName: "CHR-0002", number: 2 },
    { id: "b", sectionId: "s1", code: "CHR-0003", displayName: "CHR-0003", number: 3 },
  ]);
  const st = emptyRestoreState();
  st.sectionIds.add("s1");
  st.sectionCodeById.s1 = "CHR";
  st.sectionSkuNumbers.s1 = [1, 2, 3];
  st.skuNumberKeys.add("s1:2");
  st.skuNumberKeys.add("s1:3");
  const r = resolveRestore("sku", sk, st, new Set());
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(rowsOf(r.snapshot, "Sku").map((s) => s.code), ["CHR-0004", "CHR-0005"]);
});
