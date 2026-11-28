// Calistirma: npx --yes tsx@4.20.6 --test src/lib/imgtrim/trim.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_TRIM, cropImage, detectTrim, findContentBox, trimImage, type RgbaImage } from "./trim";

/** w x h goruntu, her piksel `fill`; sonra `rects` icindeki pikseller `color`. */
function img(w: number, h: number, fill: [number, number, number, number], rects: { x: number; y: number; w: number; h: number; c: [number, number, number, number] }[] = []): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) data.set(fill, p * 4);
  for (const r of rects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) data.set(r.c, (y * w + x) * 4);
  return { width: w, height: h, data };
}
const CLEAR: [number, number, number, number] = [0, 0, 0, 0];
const WHITE: [number, number, number, number] = [255, 255, 255, 255];
const RED: [number, number, number, number] = [200, 20, 20, 255];

test("algilama: seffaf kenar -> alpha; opak kenar -> color ve baskin renk", () => {
  assert.deepEqual(detectTrim(img(10, 10, CLEAR, [{ x: 3, y: 3, w: 2, h: 2, c: RED }])), { mode: "alpha", bgColor: null });
  const d = detectTrim(img(10, 10, WHITE, [{ x: 3, y: 3, w: 2, h: 2, c: RED }]));
  assert.equal(d.mode, "color");
  assert.deepEqual(d.bgColor, { r: 255, g: 255, b: 255 });
});

test("seffaf: sifir bosluk, pikseller aynen, girdi degismez", () => {
  const src = img(20, 12, CLEAR, [{ x: 4, y: 2, w: 5, h: 7, c: RED }]);
  const before = src.data.slice();
  const r = trimImage(src, DEFAULT_TRIM);
  assert.equal(r.mode, "alpha");
  assert.deepEqual(r.box, { x: 4, y: 2, width: 5, height: 7 });
  assert.deepEqual(r.margins, { top: 2, left: 4, bottom: 3, right: 11 });
  assert.equal(r.image.width, 5);
  assert.equal(r.image.height, 7);
  for (let i = 0; i < r.image.data.length; i += 4) assert.deepEqual([...r.image.data.subarray(i, i + 4)], RED);
  assert.deepEqual(src.data, before);
});

test("seffaf: esigin altindaki soluk gurultu kirpmayi genisletmez; esik 0 ise genisletir", () => {
  const src = img(20, 20, CLEAR, [
    { x: 8, y: 8, w: 4, h: 4, c: RED },
    { x: 0, y: 0, w: 1, h: 1, c: [255, 255, 255, 5] },
  ]);
  assert.deepEqual(trimImage(src, DEFAULT_TRIM).box, { x: 8, y: 8, width: 4, height: 4 });
  assert.deepEqual(trimImage(src, { ...DEFAULT_TRIM, alphaThreshold: 0 }).box, { x: 0, y: 0, width: 12, height: 12 });
});

test("duz zemin: beyaz kenar kesilir, zemin silinmez (ic beyaz opak kalir)", () => {
  const src = img(30, 20, WHITE, [
    { x: 5, y: 4, w: 10, h: 8, c: RED },
    { x: 8, y: 6, w: 3, h: 3, c: WHITE },
  ]);
  const r = trimImage(src, DEFAULT_TRIM);
  assert.equal(r.mode, "color");
  assert.deepEqual(r.box, { x: 5, y: 4, width: 10, height: 8 });
  const inner = ((6 - 4) * 10 + (8 - 5)) * 4;
  assert.deepEqual([...r.image.data.subarray(inner, inner + 4)], WHITE);
});

test("duz zemin: JPG benzeri hafif ton farki tolerans icinde zemin sayilir", () => {
  const src = img(20, 20, [250, 251, 249, 255], [{ x: 6, y: 7, w: 3, h: 2, c: [20, 20, 20, 255] }]);
  assert.deepEqual(trimImage(src, DEFAULT_TRIM).box, { x: 6, y: 7, width: 3, height: 2 });
  // Tolerans cok dusukse farkli ton (beyaz leke) icerik sayilir
  const noisy = img(20, 20, [250, 251, 249, 255], [
    { x: 6, y: 7, w: 3, h: 2, c: [20, 20, 20, 255] },
    { x: 1, y: 1, w: 1, h: 1, c: [210, 210, 210, 255] },
  ]);
  assert.deepEqual(trimImage(noisy, DEFAULT_TRIM).box, { x: 1, y: 1, width: 8, height: 8 });
  assert.deepEqual(trimImage(noisy, { ...DEFAULT_TRIM, tolerance: 15 }).box, { x: 6, y: 7, width: 3, height: 2 });
});

test("kip elle secilebilir: opak gorselde alpha kipi hicbir seyi kesmez", () => {
  const src = img(10, 10, WHITE, [{ x: 3, y: 3, w: 2, h: 2, c: RED }]);
  const r = trimImage(src, { ...DEFAULT_TRIM, mode: "alpha" });
  assert.deepEqual(r.box, { x: 0, y: 0, width: 10, height: 10 });
  assert.equal(r.empty, false);
});

test("bos goruntu: icerik yok, goruntu aynen doner", () => {
  const r = trimImage(img(8, 6, CLEAR), DEFAULT_TRIM);
  assert.equal(r.empty, true);
  assert.equal(r.image.width, 8);
  assert.equal(r.image.height, 6);
});

test("findContentBox ve cropImage: kose ve tek piksel", () => {
  const src = img(5, 5, CLEAR, [{ x: 4, y: 4, w: 1, h: 1, c: RED }]);
  const box = findContentBox(src, (p) => src.data[p * 4 + 3] > 0);
  assert.deepEqual(box, { x: 4, y: 4, width: 1, height: 1 });
  assert.deepEqual([...cropImage(src, box!).data], RED);
});
