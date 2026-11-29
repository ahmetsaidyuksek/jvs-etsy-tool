import { test } from "node:test";
import assert from "node:assert/strict";
import { colorNameKey, guessColor, guessColorHex, resolveColorHex, shadeForHex } from "./guess";

test("known brand color names match exactly (case/space/heather insensitive)", () => {
  const g = guessColor("  pepper ");
  assert.equal(g?.source, "known");
  assert.equal(g?.hex, "#4A4149");
  assert.equal(colorNameKey("Sport Grey"), "sport gray");
  assert.equal(colorNameKey("Hthr Navy"), "heather navy");
});

test("unknown names fall back to the longest color word", () => {
  assert.equal(guessColor("Vintage Light Blue Wash")?.hex, "#A9C9E8");
  assert.equal(guessColor("Super Soft Black")?.source, "word");
  assert.equal(guessColorHex("Lacivert"), "#262E4A");
  assert.equal(guessColorHex("Zzz"), null);
  assert.equal(guessColorHex(""), null);
});

test("stored hex wins, shade comes from luminance", () => {
  assert.equal(resolveColorHex("Black", "#123abc"), "#123ABC");
  assert.equal(resolveColorHex("Black", "bad"), guessColorHex("Black"));
  assert.equal(shadeForHex("#1D1D1F"), "dark");
  assert.equal(shadeForHex("#FFFFFF"), "light");
  assert.equal(shadeForHex("#F5D547"), "light");
});
