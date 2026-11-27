import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPalette, normalizeTransparent } from "./quantize";
import { traceImage } from "./trace-core";

type RGBA = [number, number, number, number];

/** 200x150: beyaz zemin, buyuk kirmizi kare, kucuk sari kutu, ince siyah serit (yazi gibi). */
function sample(): { width: number; height: number; data: Uint8ClampedArray } {
  const width = 200;
  const height = 150;
  const data = new Uint8ClampedArray(width * height * 4);
  const put = (x: number, y: number, c: RGBA) => data.set(c, (y * width + x) * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let c: RGBA = [255, 255, 255, 255];
      if (x >= 50 && x < 150 && y >= 10 && y < 100) c = [192, 57, 43, 255];
      if (x >= 85 && x < 115 && y >= 40 && y < 55) c = [241, 196, 15, 255];
      if (x >= 40 && x < 160 && y >= 120 && y < 126) c = [26, 26, 26, 255];
      put(x, y, c);
    }
  return { width, height, data };
}

const near = (p: { r: number; g: number; b: number }, c: RGBA) => Math.abs(p.r - c[0]) + Math.abs(p.g - c[1]) + Math.abs(p.b - c[2]) < 30;

test("palette keeps small color areas (thin black text, small yellow box)", () => {
  const pal = extractPalette(sample(), 8);
  for (const c of [[255, 255, 255, 255], [192, 57, 43, 255], [241, 196, 15, 255], [26, 26, 26, 255]] as RGBA[]) {
    assert.ok(pal.some((p) => near(p, c)), `missing ${c}`);
  }
  assert.equal(pal.length, 4);
});

test("palette never exceeds k and ignores transparent pixels", () => {
  const img = sample();
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i] === 255) img.data[i + 3] = 0;
  const pal = extractPalette(img, 2);
  assert.equal(pal.length, 2);
  assert.ok(!pal.some((p) => near(p, [255, 255, 255, 255])));
});

test("normalizeTransparent zeroes RGB of transparent pixels", () => {
  const img = { width: 1, height: 2, data: new Uint8ClampedArray([255, 255, 255, 0, 10, 20, 30, 255]) };
  normalizeTransparent(img);
  assert.deepEqual([...img.data], [0, 0, 0, 0, 10, 20, 30, 255]);
});

test("trace with background removal keeps black text black and yellow yellow", () => {
  const { svg } = traceImage(sample(), { colors: 8, preset: "balanced", removeBackground: true, singleColor: false, upscale: false } as Parameters<typeof traceImage>[1]);
  const fills = [...svg.matchAll(/fill="rgb\((\d+),(\d+),(\d+)\)"/g)].map((m) => ({ r: +m[1], g: +m[2], b: +m[3] }));
  assert.ok(fills.some((f) => near(f, [26, 26, 26, 255])), "black lost");
  assert.ok(fills.some((f) => near(f, [241, 196, 15, 255])), "yellow lost");
  assert.ok(!fills.some((f) => near(f, [255, 255, 255, 255])), "background not removed");
});
