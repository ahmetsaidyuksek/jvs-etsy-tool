// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/uploads/move-sku.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { moveListingSku, planMoveSku, renameMockupFile } from "./move-sku";

const files = [
  { id: "f1", role: "front", fileName: "CHR-0007 - 1.png", designNumber: 1, driveFileId: "d1" },
  { id: "f2", role: "back", fileName: "CHR-0007 - 1 - arka.png", designNumber: 1, driveFileId: "d2" },
  { id: "f3", role: "front", fileName: "CHR-0007 - 2.jpg", designNumber: 2, driveFileId: null },
];

test("yeni kod, dosya adlari ve ilan plani", () => {
  const plan = planMoveSku({
    oldCode: "CHR-0007",
    targetSectionCode: "HAL",
    newNumber: 12,
    files,
    listings: [
      { id: "l1", origin: "app", title: "CHR-0007", syncStatus: "synced", etsyListingId: "999" },
      { id: "l2", origin: "app", title: "Ozel baslik", syncStatus: "local", etsyListingId: null },
      { id: "l3", origin: "imported", title: "CHR-0007", syncStatus: "synced", etsyListingId: "5" },
      { id: "l4", origin: "app", title: "CHR-0007", syncStatus: "dirty", etsyListingId: "7" },
    ],
  });
  assert.equal(plan.newCode, "HAL-0012");
  assert.equal(plan.folderName, "HAL-0012");
  assert.deepEqual(
    plan.renames.map((r) => r.to),
    ["HAL-0012 - 1.png", "HAL-0012 - 1 - arka.png", "HAL-0012 - 2.jpg"],
  );
  assert.equal(plan.listings.skippedImported, 1);
  assert.deepEqual(plan.listings.updates, [
    { id: "l1", newTitle: "HAL-0012", newSku: null, markDirty: true },
    { id: "l2", newTitle: null, newSku: null, markDirty: false },
    { id: "l4", newTitle: "HAL-0012", newSku: null, markDirty: false },
  ]);
});

test("zaten dogru adda dosya yeniden adlandirilmaz", () => {
  const plan = planMoveSku({ oldCode: "A-1", targetSectionCode: "HAL", newNumber: 1, files: [{ id: "x", role: "front", fileName: "HAL-0001 - 1.png", designNumber: 1, driveFileId: "d" }], listings: [] });
  assert.equal(plan.renames.length, 0);
});

test("ilan SKU'su yeni kodla yeniden uretilir, -2 soneki ve benzersizlik korunur", () => {
  const taken = new Set(["HAL-0012-CC1"]);
  assert.equal(moveListingSku("CHR-0005", "HAL-0012", "CHR-0005-CC1", taken), "HAL-0012-CC1-2");
  assert.equal(moveListingSku("CHR-0005", "HAL-0012", "CHR-0005-HOO", taken), "HAL-0012-HOO");
  assert.equal(moveListingSku("CHR-0005", "HAL-0012", "CHR-0005-HOO-3", taken), "HAL-0012-HOO-3");
  assert.equal(moveListingSku("CHR-0005", "HAL-0012", "OZEL-SKU", taken), null);
  assert.equal(moveListingSku("CHR-0005", "HAL-0012", null, taken), null);
});

test("mockup dosya adlari ve plan", () => {
  assert.equal(renameMockupFile("CHR-0005", "HAL-0012", "CHR-0005 - 1 - Black - Ön.jpg"), "HAL-0012 - 1 - Black - Ön.jpg");
  assert.equal(renameMockupFile("CHR-0005", "HAL-0012", "baska.jpg"), null);
  const plan = planMoveSku({
    oldCode: "CHR-0005",
    targetSectionCode: "HAL",
    newNumber: 12,
    files: [],
    mockups: [
      { id: "m1", driveFileId: "g1", fileName: "CHR-0005 - 1 - Black - Ön.jpg" },
      { id: "m2", driveFileId: null, fileName: "x.jpg" },
    ],
    takenListingSkus: [],
    listings: [
      { id: "a", origin: "app", title: "t", syncStatus: "synced", etsyListingId: "1", sku: "CHR-0005-CC1" },
      { id: "b", origin: "imported", title: "t", syncStatus: "synced", etsyListingId: "2", sku: "CHR-0005-CC1-2" },
    ],
  });
  assert.deepEqual(plan.mockupRenames, [{ id: "m1", driveFileId: "g1", from: "CHR-0005 - 1 - Black - Ön.jpg", to: "HAL-0012 - 1 - Black - Ön.jpg" }]);
  assert.deepEqual(plan.listings.updates.map((u) => [u.id, u.newSku, u.markDirty]), [["a", "HAL-0012-CC1", true]]);
});
