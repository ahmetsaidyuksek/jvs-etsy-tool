import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { finalizeImage } from "./engine";
import { findBatchDuplicates } from "./duplicates";
import { alphaScanOf, computeToneStats, marginsOf, newAlphaScan, scanAlphaBand, suggestInkTone, transparentShare } from "./pixels";
import { evaluateQuality, meetsResolution, type QualityInput } from "./quality";

/** Sentetik RGBA: her piksel için fn(x, y) -> [r,g,b,a] */
function image(w: number, h: number, fn: (x: number, y: number) => [number, number, number, number]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out.set(fn(x, y), (y * w + x) * 4);
  }
  return out;
}

test("ton: acik tasarim -> light", () => {
  const px = image(10, 10, () => [240, 240, 240, 255]);
  assert.deepEqual(suggestInkTone(computeToneStats(px)), { tone: "light", confidence: "high" });
});

test("ton: koyu tasarim -> dark", () => {
  const px = image(10, 10, () => [10, 10, 20, 255]);
  assert.deepEqual(suggestInkTone(computeToneStats(px)), { tone: "dark", confidence: "high" });
});

test("ton: karisik tasarim -> any (dusuk guven)", () => {
  const px = image(10, 10, (x) => (x < 5 ? [250, 250, 250, 255] : [5, 5, 5, 255]));
  assert.deepEqual(suggestInkTone(computeToneStats(px)), { tone: "any", confidence: "low" });
});

test("ton: baskin acik ama %25+ koyu piksel -> any", () => {
  // %70 acik, %30 koyu
  const px = image(10, 10, (x) => (x < 7 ? [250, 250, 250, 255] : [0, 0, 0, 255]));
  assert.equal(suggestInkTone(computeToneStats(px)).tone, "any");
});

test("ton: seffaf pikseller (alfa < 32) sayilmaz", () => {
  // Gorunen: acik; seffaf kisim siyah RGB tasiyor ama sayilmamali.
  const px = image(10, 10, (x) => (x < 3 ? [250, 250, 250, 255] : [0, 0, 0, 0]));
  const stats = computeToneStats(px);
  assert.equal(stats.count, 30);
  assert.equal(suggestInkTone(stats).tone, "light");
});

test("ton: tamamen seffaf -> any, sayac 0", () => {
  const stats = computeToneStats(image(4, 4, () => [0, 0, 0, 0]));
  assert.equal(stats.count, 0);
  assert.deepEqual(suggestInkTone(stats), { tone: "any", confidence: "low" });
});

test("alfa taramasi: sinir kutusu ve seffaflik orani", () => {
  // 10x10, gorunen blok x:2..5, y:3..6 (4x4=16 piksel)
  const px = image(10, 10, (x, y) => (x >= 2 && x <= 5 && y >= 3 && y <= 6 ? [1, 2, 3, 255] : [0, 0, 0, 0]));
  const s = alphaScanOf(px, 10, 10);
  assert.deepEqual([s.minX, s.minY, s.maxX, s.maxY], [2, 3, 5, 6]);
  assert.equal(s.visible, 16);
  assert.equal(transparentShare(s), 84 / 100);
  assert.deepEqual(marginsOf(s), { left: 2, top: 3, right: 4, bottom: 3 });
});

test("alfa taramasi: serit serit tarama tek seferle ayni sonucu verir", () => {
  const fn = (x: number, y: number): [number, number, number, number] => (x >= 1 && x <= 7 && y >= 4 && y <= 8 ? [9, 9, 9, 200] : [0, 0, 0, 3]);
  const w = 12;
  const h = 12;
  const whole = alphaScanOf(image(w, h, fn), w, h);
  const banded = newAlphaScan(w, h);
  for (let y = 0; y < h; y += 5) {
    const rows = Math.min(5, h - y);
    scanAlphaBand(banded, image(w, rows, (x, yy) => fn(x, y + yy)), y);
  }
  assert.deepEqual(banded, whole);
});

test("alfa < 8 gorunmez sayilir", () => {
  const s = alphaScanOf(image(8, 8, () => [255, 255, 255, 7]), 8, 8);
  assert.equal(s.visible, 0);
  assert.equal(marginsOf(s), null);
});

const base: QualityInput = { role: "front", mime: "image/png", width: 4500, height: 5400, bytes: 10 * 1024 * 1024, transparentShare: 0.4, empty: false };
const codes = (i: Partial<QualityInput>) => evaluateQuality({ ...base, ...i }).map((x) => `${x.level}:${x.code}`);

test("kalite: temiz dosya sorunsuz", () => {
  assert.deepEqual(codes({}), []);
});

test("kalite: cozunurluk yon fark etmeden degerlendirilir", () => {
  assert.equal(meetsResolution("front", 5400, 4500), true);
  assert.equal(meetsResolution("back", 4500, 5400), true);
  assert.equal(meetsResolution("front", 4000, 5400), false);
  assert.deepEqual(codes({ width: 3000, height: 3000 }), ["warn:resolution"]);
  assert.deepEqual(codes({ role: "sleeve", width: 1500, height: 1500 }), []);
  assert.deepEqual(codes({ role: "sleeve", width: 1400, height: 2000 }), ["warn:resolution"]);
});

test("kalite: seffaflik uyarilari", () => {
  assert.deepEqual(codes({ transparentShare: 0 }), ["warn:no-alpha"]);
  assert.deepEqual(codes({ transparentShare: 0.0099 }), ["warn:no-alpha"]);
  assert.deepEqual(codes({ transparentShare: 0.01 }), []);
  // JPEG her zaman uyarir (tek uyari)
  assert.deepEqual(codes({ mime: "image/jpeg", transparentShare: 0.5 }), ["warn:jpeg"]);
});

test("kalite: buyuk dosya uyarisi ve engeli", () => {
  assert.deepEqual(codes({ bytes: 60 * 1024 * 1024 }), ["warn:large"]);
  assert.deepEqual(codes({ bytes: 101 * 1024 * 1024 }), ["block:too-large"]);
});

test("kalite: bos gorsel engellenir", () => {
  assert.deepEqual(codes({ empty: true, transparentShare: 1 }), ["block:empty"]);
});

test("tekrar: ayni toplu yuklemede ikinci ve sonraki kopyalar isaretlenir", () => {
  const dups = findBatchDuplicates([
    { id: "a", hash: "h1" },
    { id: "b", hash: "h2" },
    { id: "c", hash: "h1" },
    { id: "d", hash: null },
    { id: "e", hash: null },
    { id: "f", hash: "h1" },
  ]);
  assert.deepEqual([...dups], [
    ["c", "a"],
    ["f", "a"],
  ]);
});


test("file preparation hashes the original upload without cropping or converting",async()=>{const bytes=new Uint8Array([1,2,3,4,5]);const file=new Blob([bytes],{type:"image/webp"});const result=await finalizeImage(file);assert.equal(result.size,file.size);assert.equal(result.hash,createHash("sha256").update(bytes).digest("hex"));assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes);assert.ok(!("blob" in result));});
