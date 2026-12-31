import { test } from "node:test";
import assert from "node:assert/strict";
import { inkBounds, placement } from "./images";

test("Lab trims empty margins but keeps soft edges and interior gaps", () => {
  const data = new Uint8ClampedArray(5 * 6 * 4);
  assert.equal(inkBounds(data, 5, 6), null);
  data[(5 + 1) * 4 + 3] = 20;
  data[(20 + 2) * 4 + 3] = 255;
  assert.deepEqual(inkBounds(data, 5, 6), { x: 1, y: 1, w: 2, h: 4 });
});

test("Scaling a print preserves the selected center, proportions and angle", () => {
  const box = placement({ x: 0.4, y: 0.6, w: 0.4, h: 0.5, scale: 80, angle: -7, fallback: false });
  assert.equal(box.x + box.w / 2, 0.4);
  assert.equal(box.y + box.h / 2, 0.6);
  assert.ok(Math.abs(box.w / box.h - 0.8) < 1e-6);
  assert.equal(box.rotation, -7);
});
