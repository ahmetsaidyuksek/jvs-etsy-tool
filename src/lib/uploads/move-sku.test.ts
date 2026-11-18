// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/uploads/move-sku.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { planMoveSku } from "./move-sku";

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
    { id: "l1", newTitle: "HAL-0012", markDirty: true },
    { id: "l2", newTitle: null, markDirty: false },
    { id: "l4", newTitle: "HAL-0012", markDirty: false },
  ]);
});

test("zaten dogru adda dosya yeniden adlandirilmaz", () => {
  const plan = planMoveSku({ oldCode: "A-1", targetSectionCode: "HAL", newNumber: 1, files: [{ id: "x", role: "front", fileName: "HAL-0001 - 1.png", designNumber: 1, driveFileId: "d" }], listings: [] });
  assert.equal(plan.renames.length, 0);
});
