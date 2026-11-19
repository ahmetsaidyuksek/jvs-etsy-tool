import assert from "node:assert/strict";
import { test } from "node:test";
import { designQuestion } from "@/lib/personalization";
import type { PrintArea } from "@/lib/mockups/geometry";
import {
  adaptPersonalizationForDesigns,
  copiesImages,
  copyBoxesForTarget,
  copyProfileName,
  copyTitle,
  partitionCopyable,
  targetPairConflict,
  validBoxCopyTargets,
} from "./plan";

test("copyProfileName: (kopya), (kopya 2), uzunluk siniri", () => {
  assert.equal(copyProfileName("Comfort Colors", new Set(["Comfort Colors"])), "Comfort Colors (kopya)");
  assert.equal(copyProfileName("Comfort Colors", new Set(["Comfort Colors (kopya)"])), "Comfort Colors (kopya 2)");
  assert.equal(copyProfileName("A", new Set(["a (KOPYA)", "A (kopya 2)"])), "A (kopya 3)");
  const long = copyProfileName("x".repeat(80), new Set());
  assert.equal(long.length, 80);
  assert.ok(long.endsWith(" (kopya)"));
});

test("partitionCopyable: yalniz yuklenmis + Drive dosyali", () => {
  const rows = [
    { status: "uploaded", driveFileId: "a" },
    { status: "pending", driveFileId: null },
    { status: "failed", driveFileId: "b" },
    { status: "uploaded", driveFileId: null },
  ];
  const r = partitionCopyable(rows);
  assert.equal(r.copy.length, 1);
  assert.equal(r.skipped, 3);
});

test("targetPairConflict: ayni SKU x profil cifti engellenir", () => {
  const existing = [
    { skuId: "s1", profileId: "p1" },
    { skuId: "s2", profileId: null },
  ];
  assert.match(targetPairConflict({ skuId: "s1", profileId: "p1" }, existing) ?? "", /zaten bir ilan/);
  assert.equal(targetPairConflict({ skuId: "s1", profileId: "p2" }, existing), null);
  assert.equal(targetPairConflict({ skuId: "s3", profileId: "p1" }, existing), null);
});

test("copiesImages: yalniz ayni SKU", () => {
  assert.equal(copiesImages("s1", "s1"), true);
  assert.equal(copiesImages("s1", "s2"), false);
  assert.equal(copiesImages(null, "s2"), false);
});

test("copyTitle", () => {
  assert.equal(copyTitle("Retro Cat Tee", "HAL-0001", "HAL-0002", true), "Retro Cat Tee");
  assert.equal(copyTitle("HAL-0001", "HAL-0001", "HAL-0002", false), "HAL-0002");
  assert.equal(copyTitle("Retro Cat Tee", "HAL-0001", "HAL-0002", false), "Retro Cat Tee");
  assert.equal(copyTitle("HAL-0001", null, "HAL-0002", false), "HAL-0001");
});

test("adaptPersonalizationForDesigns: Design listesi hedef tasarim sayisina gore", () => {
  const text = { type: "text_input" as const, text: "Personalization", instructions: "", required: false, maxChars: 256, maxFiles: null, options: [] };
  const out = adaptPersonalizationForDesigns([text, designQuestion(2)], 4);
  assert.equal(out.length, 2);
  assert.deepEqual(out[1].options, ["Design 1", "Design 2", "Design 3", "Design 4"]);
  assert.equal(adaptPersonalizationForDesigns([text, designQuestion(3)], 1).length, 1);
  assert.equal(adaptPersonalizationForDesigns([text], 2).length, 2);
});

const box = (id: string, extra: Partial<PrintArea> = {}): PrintArea => ({
  id,
  role: "front",
  x: 0.2,
  y: 0.2,
  w: 0.3,
  h: 0.3,
  alignH: "center",
  alignV: "top",
  ...extra,
});

test("copyBoxesForTarget: tum alanlar korunur, kimlikler yenilenir", () => {
  const src: PrintArea[] = [
    box("a", { rotation: 15, shading: 0.4, warp: 0.2, size: "mini", miniScale: 0.5, alignH: "left", alignV: "bottom" }),
    box("b", {
      role: "back",
      quad: [
        { x: 0.2, y: 0.2 },
        { x: 0.5, y: 0.22 },
        { x: 0.5, y: 0.5 },
        { x: 0.2, y: 0.5 },
      ],
    }),
  ];
  const out = copyBoxesForTarget(src);
  assert.equal(out.length, 2);
  assert.notEqual(out[0].id, "a");
  assert.notEqual(out[0].id, out[1].id);
  assert.equal(out[0].rotation, 15);
  assert.equal(out[0].shading, 0.4);
  assert.equal(out[0].warp, 0.2);
  assert.equal(out[0].size, "mini");
  assert.equal(out[0].miniScale, 0.5);
  assert.equal(out[0].alignH, "left");
  assert.equal(out[0].alignV, "bottom");
  assert.equal(out[1].role, "back");
  assert.equal(out[1].quad?.length, 4);
  assert.equal(src[0].id, "a");
  assert.notEqual(copyBoxesForTarget(src)[0].id, out[0].id);
});

test("copyBoxesForTarget: bos kutu listesi hedefin kutularini bosaltir", () => {
  assert.deepEqual(copyBoxesForTarget([]), []);
});

test("validBoxCopyTargets: kaynak, baska profil ve tekrarlar elenir", () => {
  const same = new Set(["m1", "m2", "m3"]);
  assert.deepEqual(validBoxCopyTargets("m1", ["m1", "m2", "m2", "zzz", "m3"], same), ["m2", "m3"]);
});
