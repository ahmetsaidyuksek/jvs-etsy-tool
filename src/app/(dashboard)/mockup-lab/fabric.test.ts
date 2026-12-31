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
  assert.ok(maps.extraX.every(v => v === 0) && maps.extraY.every(v => v === 0));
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
  const ink = photo(x => x < 32 ? 255 : 0, 62);
  const neutral = { light: 0, folds: 0, texture: 0, color: 100, saturation: 100, perspective: 0 };
  printInk(flat, maps, ink, print, neutral);
  printInk(shirt, maps, ink, print, { ...neutral, folds: 100 });
  assert.equal(flat.data[at(50, 50)], 255);
  assert.ok(shirt.data[at(50, 50)] < 225);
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

const geometryOnly = { ...natural, folds: 100, light: 0, texture: 0, color: 100, perspective: 0 };
const valley = (x: number) => 210 - 160 * Math.exp(-(((x - 39) / 4) ** 2));

test("The same motif keeps its original footprint on flat fabric at any fold setting", () => {
  const shirt = photo(() => 180), control = structuredClone(shirt);
  const ink = photo((x, y) => (x + 3 * y) % 7 * 35, 62);
  const maps = fabricMaps(shirt.data, 100, 100);
  for (const radians of [0, 0.64]) {
    printInk(control, maps, ink, { ...print, radians }, { ...geometryOnly, folds: 0 });
    printInk(shirt, maps, ink, { ...print, radians }, { ...geometryOnly, perspective: 100 });
    assert.deepEqual(shirt.data, control.data);
  }
});

test("Neither lip of a crease broadens a printed stripe along either axis", () => {
  for (const horizontal of [false, true]) {
    const axis = (x: number, y: number) => horizontal ? y : x;
    const shirt = photo((x, y) => valley(axis(x, y)));
    const maps = fabricMaps(shirt.data, 100, 100);
    // A ramp makes the source coordinate readable directly from the output.
    const ink = photo((x, y) => 4 * axis(x, y), 62);
    printInk(shirt, maps, ink, print, geometryOnly);
    const sample = (n: number) => shirt.data[horizontal ? at(50, n) : at(n, 50)];
    for (let i = 30; i <= 68; i++) {
      assert.ok(sample(i) - sample(i - 1) >= 4, "no stretched or repeated samples");
    }
    assert.ok(sample(39) - sample(33) > 24);
    assert.ok(sample(45) - sample(39) > 24);
    assert.equal(sample(56), 4 * 37, "flat side keeps its size and position");
  }
});

test("A curved fold follows the photo while the original ink remains intact", () => {
  const shirt = photo((x, y) => valley(x + 15 * Math.sin(y / 13)));
  const ink = photo(x => 4 * x, 62), original = ink.data.slice();
  printInk(shirt, fabricMaps(shirt.data, 100, 100), ink, print, geometryOnly);
  assert.notEqual(shirt.data[at(36, 28)], shirt.data[at(36, 54)]);
  assert.deepEqual(ink.data, original);
});
