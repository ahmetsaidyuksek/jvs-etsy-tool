import assert from "node:assert/strict";
import { test } from "node:test";
import { getPickerConfig, mapPickerResponse } from "./picker";
import { buildMovePlan } from "./root-move-plan";

test("getPickerConfig: eksikse null", () => {
  assert.equal(getPickerConfig({}), null);
  assert.equal(getPickerConfig({ apiKey: "k", projectNumber: " " }), null);
  assert.deepEqual(getPickerConfig({ apiKey: " k ", projectNumber: "123" }), { apiKey: "k", projectNumber: "123" });
});

test("mapPickerResponse: secilenleri esler, iptali null yapar", () => {
  assert.equal(mapPickerResponse({ action: "cancel" }), null);
  assert.equal(mapPickerResponse(undefined), null);
  assert.equal(mapPickerResponse({ action: "picked", docs: [] }), null);
  const items = mapPickerResponse({
    action: "picked",
    docs: [
      { id: "a", name: "x.png", mimeType: "image/png", parentId: "p", sizeBytes: 12 },
      { id: "b", name: "y", mimeType: "video/mp4", sizeBytes: "34" },
      { name: "kimliksiz" },
    ],
  });
  assert.deepEqual(items, [
    { id: "a", name: "x.png", mimeType: "image/png", parentId: "p", sizeBytes: 12 },
    { id: "b", name: "y", mimeType: "video/mp4", sizeBytes: 34 },
  ]);
});

test("buildMovePlan: eski kokteki klasorleri tasir, digerlerini atlar", () => {
  const plan = buildMovePlan({
    oldRootId: "OLD",
    newRootId: "NEW",
    candidates: [
      { label: "A", folderId: "a", parents: ["OLD"] },
      { label: "B", folderId: "b", parents: ["NEW"] },
      { label: "C", folderId: "c", parents: ["ELSE"] },
      { label: "D", folderId: "d", parents: null },
      { label: "E", folderId: "NEW", parents: ["OLD"] },
      { label: "A2", folderId: "a", parents: ["OLD"] },
    ],
  });
  assert.deepEqual(plan.move, [{ label: "A", folderId: "a" }]);
  assert.deepEqual(plan.skip.map((s) => s.reason), ["already", "not-under-old-root", "unknown", "is-new-root"]);
});
