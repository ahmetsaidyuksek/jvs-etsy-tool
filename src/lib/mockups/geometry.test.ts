import assert from "node:assert/strict";
import { test } from "node:test";
import { clampRect, isValidRect, moveRect, normalizeRect, parsePrintAreas, placeDesign, resizeRect } from "./geometry";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} !~ ${b}`);

test("normalizeRect: sira onemsiz, 0..1 icine kirpilir", () => {
  const r = normalizeRect({ x: 0.6, y: 0.7 }, { x: 0.2, y: 0.1 });
  near(r.x, 0.2);
  near(r.y, 0.1);
  near(r.w, 0.4);
  near(r.h, 0.6);
  const c = normalizeRect({ x: -0.5, y: 0.5 }, { x: 1.5, y: 2 });
  assert.deepEqual(c, { x: 0, y: 0.5, w: 1, h: 0.5 });
});

test("isValidRect: cok kucuk kutu gecersiz", () => {
  assert.equal(isValidRect({ x: 0, y: 0, w: 0.01, h: 0.5 }), false);
  assert.equal(isValidRect({ x: 0, y: 0, w: 0.1, h: 0.1 }), true);
});

test("clampRect: en kucuk boyut ve sinirlar", () => {
  const r = clampRect({ x: 0.95, y: -1, w: 0.001, h: 2 });
  assert.ok(r.w >= 0.03 && r.h === 1);
  assert.ok(r.x + r.w <= 1 + 1e-9);
  assert.equal(r.y, 0);
});

test("moveRect: sinirda durur, boyut degismez", () => {
  const r = moveRect({ x: 0.5, y: 0.5, w: 0.3, h: 0.3 }, 0.9, -0.9);
  near(r.x, 0.7);
  near(r.y, 0);
  near(r.w, 0.3);
  near(r.h, 0.3);
});

test("resizeRect: karsi kose sabit", () => {
  const base = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
  const se = resizeRect(base, "se", { x: 0.8, y: 0.9 });
  near(se.x, 0.2);
  near(se.y, 0.2);
  near(se.w, 0.6);
  near(se.h, 0.7);
  const nw = resizeRect(base, "nw", { x: 0.1, y: 0.0 });
  near(nw.x, 0.1);
  near(nw.y, 0);
  near(nw.x + nw.w, 0.6);
  near(nw.y + nw.h, 0.6);
});

test("resizeRect: sabit koseyi gecemez, en kucuk boyut korunur, 0..1 disina cikmaz", () => {
  const base = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
  const flipped = resizeRect(base, "se", { x: 0.1, y: 0.1 });
  near(flipped.x, 0.2);
  near(flipped.w, 0.03);
  near(flipped.h, 0.03);
  const out = resizeRect(base, "ne", { x: 5, y: -5 });
  near(out.x, 0.2);
  near(out.y, 0);
  near(out.x + out.w, 1);
  near(out.y + out.h, 0.6);
});

test("placeDesign contain: dar-uzun tasarim kutunun yuksekligine oturur, ortalanir", () => {
  // Gorsel 1000x2000; kutu 0.4x0.2 -> 400x400 px; tasarim 100x200
  const r = placeDesign({ x: 0.3, y: 0.1, w: 0.4, h: 0.2 }, 1000, 2000, 100, 200, "center");
  near(r.h, 400);
  near(r.w, 200);
  near(r.x, 400);
  near(r.y, 200);
});

test("placeDesign top-center: tasarim kutunun ustune yaslanir", () => {
  // kutu 400x400 px, tasarim 200x100 (yatay) -> 400x200
  const top = placeDesign({ x: 0.3, y: 0.1, w: 0.4, h: 0.2 }, 1000, 2000, 200, 100, "top-center");
  near(top.w, 400);
  near(top.h, 200);
  near(top.x, 300);
  near(top.y, 200);
  const mid = placeDesign({ x: 0.3, y: 0.1, w: 0.4, h: 0.2 }, 1000, 2000, 200, 100, "center");
  near(mid.y, 300);
});

test("placeDesign: sifir boyut guvenli", () => {
  const r = placeDesign({ x: 0, y: 0, w: 0.5, h: 0.5 }, 100, 100, 0, 10, "center");
  assert.equal(r.w, 0);
});

test("parsePrintAreas: bozuk girdileri atar, varsayilan hizalama", () => {
  const json = JSON.stringify([
    { id: "a", role: "front", x: 0.3, y: 0.2, w: 0.4, h: 0.4, align: "center" },
    { id: "b", role: "bogus", x: 0, y: 0, w: 1, h: 1 },
    { id: "c", role: "back", x: "x", y: 0, w: 1, h: 1 },
    { role: "sleeve", x: 0.1, y: 0.1, w: 0.1, h: 0.1 },
  ]);
  const out = parsePrintAreas(json);
  assert.equal(out.length, 2);
  assert.equal(out[0].align, "center");
  assert.equal(out[1].align, "top-center");
  assert.ok(out[1].id.length > 0);
  assert.deepEqual(parsePrintAreas("not json"), []);
  assert.deepEqual(parsePrintAreas(null), []);
});
