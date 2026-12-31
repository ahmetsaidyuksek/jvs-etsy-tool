import { test } from "node:test";
import assert from "node:assert/strict";
import { fabricMaps, natural, printInk, presets, selectedPreset } from "./fabric";

function photo(shade: (x: number, y: number) => number, size = 100) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = shade(i % size, Math.floor(i / size));
    data.set([v, v, v, 255], i * 4);
  }
  return { width: size, height: size, data };
}
const print = { cx: 50, cy: 50, width: 60, height: 60, radians: 0 };
const at = (x: number, y: number) => (y * 100 + x) * 4;

test("Flat fabric introduces no false folds and keeps fully clear pixels untouched", () => {
  const shirt = photo(() => 30), ink = photo(() => 255, 62);
  const maps = fabricMaps(shirt.data, 100, 100);
  assert.ok(maps.dx.every(v => v === 0) && maps.dy.every(v => v === 0));
  ink.data.fill(0);
  const before = shirt.data.slice();
  printInk(shirt, maps, ink, print, natural);
  assert.deepEqual(before, shirt.data);
});

test("Light and weave transfer to pigment without affecting the background", () => {
  const shirt = photo((x, y) => (x < 50 ? 65 : 150) + y % 2 * 10);
  const maps = fabricMaps(shirt.data, 100, 100);
  printInk(shirt, maps, photo(() => 200, 62), print, natural);
  assert.ok(shirt.data[at(36, 50)] < shirt.data[at(64, 50)]);
  assert.ok(shirt.data[at(36, 50)] < shirt.data[at(36, 51)]);
  assert.equal(shirt.data[at(3, 2)], 65);
  assert.equal(shirt.data[at(36, 50) + 3], 255);
});

test("Folds move printed lines, and a fully opaque print can keep its original color", () => {
  const shirt = photo(x => x < 50 ? 20 : 210), flat = structuredClone(shirt);
  const maps = fabricMaps(shirt.data, 100, 100);
  const ink = photo(x => x < 31 ? 255 : 0, 62);
  const neutral = { light: 0, folds: 0, texture: 0, color: 100, saturation: 100, perspective: 0 };
  printInk(flat, maps, ink, print, neutral);
  printInk(shirt, maps, ink, print, { ...neutral, folds: 100 });
  assert.equal(flat.data[at(50, 50)], 0);
  assert.ok(shirt.data[at(50, 50)] > 120);
});

test("Presets identify custom settings without modifying the defaults", () => {
  assert.equal(selectedPreset({ ...natural, texture: 0 }), undefined);
  assert.equal(selectedPreset({ ...natural }), "natural");
  assert.ok(presets.soft.color < natural.color && natural.color < presets.vivid.color);
  assert.ok(presets.soft.texture > presets.vivid.texture);
});

test("Zero saturation removes chroma without changing the shirt", () => {
  const shirt = photo(() => 130);
  const ink = photo(() => 10, 62);
  for (let i = 0; i < ink.data.length; i += 4) ink.data[i] = 225;
  printInk(shirt, fabricMaps(shirt.data, 100, 100), ink, print, { ...natural, saturation: 0 });
  const i = at(50, 50);
  assert.equal(shirt.data[i], shirt.data[i + 1]);
  assert.equal(shirt.data[0], 130);
});
