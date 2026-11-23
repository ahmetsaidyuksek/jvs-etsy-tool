import { test } from "node:test";
import assert from "node:assert/strict";
import { asColorSort, sortColors, type Shade } from "./types";

const c = (name: string, shade: Shade, rank: number) => ({ name, shade, rank });
const colors = [c("White", "light", 1), c("black", "dark", 2), c("Blue Jean", "dark", 3), c("Butter", "light", 4), c("Ivory", "light", 5)];
const names = (xs: { name: string }[]) => xs.map((x) => x.name);

test("manual keeps rank order", () => {
  assert.deepEqual(names(sortColors(colors, "manual")), ["White", "black", "Blue Jean", "Butter", "Ivory"]);
});

test("alpha is case-insensitive A–Z, alpha-desc reverses", () => {
  assert.deepEqual(names(sortColors(colors, "alpha")), ["black", "Blue Jean", "Butter", "Ivory", "White"]);
  assert.deepEqual(names(sortColors(colors, "alpha-desc")), ["White", "Ivory", "Butter", "Blue Jean", "black"]);
});

test("dark-first / light-first group by shade, alphabetical inside", () => {
  assert.deepEqual(names(sortColors(colors, "dark-first")), ["black", "Blue Jean", "Butter", "Ivory", "White"]);
  assert.deepEqual(names(sortColors(colors, "light-first")), ["Butter", "Ivory", "White", "black", "Blue Jean"]);
});

test("does not mutate input; unknown mode falls back to manual", () => {
  const before = names(colors);
  sortColors(colors, "alpha");
  assert.deepEqual(names(colors), before);
  assert.equal(asColorSort("weird"), "manual");
  assert.equal(asColorSort(null), "manual");
  assert.equal(asColorSort("dark-first"), "dark-first");
});
