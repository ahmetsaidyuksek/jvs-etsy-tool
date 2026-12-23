import assert from "node:assert/strict";
import { test } from "node:test";
import { orderedRunItems, readRunCheckpoint, runFingerprint, unfinishedRunRows, type RunItem } from "./run-resume";

const items: RunItem[] = [
  { designId: "d1", blankMockupId: "m1", size: 100, selected: true },
  { designId: "d2", blankMockupId: "m2", size: 200, selected: true },
  { designId: "d3", blankMockupId: "m3", size: 300, selected: false },
];
const rows = items.map((item, i) => ({ skuId: "sku", profileId: "profile", designId: item.designId,
  blankMockupId: item.blankMockupId, sizeBytes: item.size, selected: item.selected,
  rank: item.selected ? i + 1 : 0, status: i === 0 ? "uploaded" : "failed", driveFileId: i === 0 ? "drive" : null }));

test("resume only failed/pending files, preserving original selected rank", () => {
  assert.deepEqual(unfinishedRunRows(rows, "sku", "profile", items), rows.slice(1));
  assert.deepEqual(unfinishedRunRows(rows.map(r => ({ ...r, status: "uploaded", driveFileId: "id" })), "sku", "profile", items), []);
  assert.deepEqual(orderedRunItems([items[2], items[0], items[1]]), items);
});
test("reject changed selection, rank, byte size, another pair or trashed rows", () => {
  assert.equal(unfinishedRunRows(rows, "other", "profile", items), null);
  assert.equal(unfinishedRunRows(rows, "sku", "profile", [items[1], items[0], items[2]]), null);
  assert.equal(unfinishedRunRows(rows, "sku", "profile", [{ ...items[0], size: 101 }, ...items.slice(1)]), null);
  assert.equal(unfinishedRunRows(rows.map((r, i) => i === 0 ? { ...r, status: "trashed" } : r), "sku", "profile", items), null);
  assert.equal(unfinishedRunRows(rows.slice(0, 2), "sku", "profile", items), null);
});
test("checkpoint only resumes identical unexpired jobs", () => {
  const cp = { runId: "12345678-1234-4123-8123-123456789abc", fingerprint: "hash", phase: "finalizing", savedAt: 100 };
  const raw = JSON.stringify(cp);
  assert.deepEqual(readRunCheckpoint(raw, "hash", 200), cp);
  assert.equal(readRunCheckpoint(raw, "other", 200), null);
  assert.equal(readRunCheckpoint(raw, "hash", 100 + 86400001), null);
  assert.equal(readRunCheckpoint("broken", "hash", 200), null);
});
test("same-size changed image or different order never resumes previous bytes", async () => {
  const a = { ...items[0], blob: new Blob(["abc"]) };
  const b = { ...items[0], blob: new Blob(["xyz"]) };
  const c = { ...items[1], blob: new Blob(["def"]) };
  assert.notEqual(await runFingerprint([a, c], true), await runFingerprint([b, c], true));
  assert.notEqual(await runFingerprint([a, c], true), await runFingerprint([c, a], true));
  assert.notEqual(await runFingerprint([a, c], true), await runFingerprint([a, c], false));
  assert.equal(await runFingerprint([a, c], true), await runFingerprint([a, c], true));
});
