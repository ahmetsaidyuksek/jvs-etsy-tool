import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_MINI_SCALE,
  DEFAULT_SHADING,
  MAX_PRINT_AREAS,
  PRINT_ROLES,
  DEFAULT_WARP,
  applyHomography,
  areaRotation,
  areaShading,
  areaWarp,
  areaMiniScale,
  clampRect,
  defaultBoxForRole,
  localPlacement,
  migrateAlign,
  computeHomography,
  invertHomography,
  isConvexQuad,
  isValidRect,
  moveQuad,
  moveRect,
  normalizeAngle,
  normalizeRect,
  parsePrintAreas,
  placeDesign,
  placeDesignCorners,
  quadBounds,
  rectToQuad,
  resetToRect,
  resizeRect,
  resizeRotatedRect,
  rotatePoint,
  rotationFromPointer,
  sanitizePrintAreas,
  setQuadCorner,
  snapAngle,
  type Point,
  type PrintArea,
  type Quad,
} from "./geometry";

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
  const r = placeDesign({ x: 0.3, y: 0.1, w: 0.4, h: 0.2 }, 1000, 2000, 100, 200, {});
  near(r.h, 400);
  near(r.w, 200);
  near(r.x, 400);
  near(r.y, 200);
});

test("placeDesign alignV top: tasarim kutunun ustune yaslanir", () => {
  // kutu 400x400 px, tasarim 200x100 (yatay) -> 400x200
  const top = placeDesign({ x: 0.3, y: 0.1, w: 0.4, h: 0.2 }, 1000, 2000, 200, 100, { alignV: "top" });
  near(top.w, 400);
  near(top.h, 200);
  near(top.x, 300);
  near(top.y, 200);
  const mid = placeDesign({ x: 0.3, y: 0.1, w: 0.4, h: 0.2 }, 1000, 2000, 200, 100, {});
  near(mid.y, 300);
});

test("placeDesign: sifir boyut guvenli", () => {
  const r = placeDesign({ x: 0, y: 0, w: 0.5, h: 0.5 }, 100, 100, 0, 10, {});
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
  assert.deepEqual([out[0].alignH, out[0].alignV], ["center", "middle"]);
  assert.deepEqual([out[1].alignH, out[1].alignV], ["center", "top"]);
  assert.ok(out[1].id.length > 0);
  assert.deepEqual(parsePrintAreas("not json"), []);
  assert.deepEqual(parsePrintAreas(null), []);
});

// --- Donme / perspektif -------------------------------------------------------------

const nearP = (a: Point, b: Point, eps = 1e-6) => {
  assert.ok(Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps, `(${a.x},${a.y}) !~ (${b.x},${b.y})`);
};
const box = (over: Partial<PrintArea> = {}): PrintArea => ({
  id: "a",
  role: "front",
  x: 0.3,
  y: 0.1,
  w: 0.4,
  h: 0.2,
  alignH: "center",
  alignV: "top",
  ...over,
});
const SQ: Point[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const Q1: Quad = [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 0.6 }, { x: 0.2, y: 0.6 }];

test("normalizeAngle: (-180,180] ve sonsuz -> 0", () => {
  assert.equal(normalizeAngle(190), -170);
  assert.equal(normalizeAngle(-180), 180);
  assert.equal(normalizeAngle(180), 180);
  assert.equal(normalizeAngle(720), 0);
  assert.equal(normalizeAngle(-190), 170);
  assert.equal(normalizeAngle(NaN), 0);
  assert.equal(normalizeAngle(Infinity), 0);
});

test("rotatePoint: 90 derece saat yonu (y asagi)", () => {
  nearP(rotatePoint({ x: 1, y: 0 }, { x: 0, y: 0 }, 90), { x: 0, y: 1 });
});

test("areaShading/Warp/Rotation: varsayilanlar", () => {
  assert.equal(areaShading({}), DEFAULT_SHADING);
  assert.equal(areaWarp({}), DEFAULT_WARP);
  assert.equal(areaRotation({}), 0);
  assert.equal(areaShading({ shading: 0.2 }), 0.2);
});

test("computeHomography: kose eslemesi, ic nokta ve ters donusum", () => {
  const dst: Point[] = [{ x: 100, y: 50 }, { x: 300, y: 80 }, { x: 280, y: 260 }, { x: 90, y: 200 }];
  const H = computeHomography(SQ, dst);
  assert.ok(H && H.length === 9 && H[8] === 1);
  SQ.forEach((p, i) => nearP(applyHomography(H!, p), dst[i]));
  // Afin (paralelkenar) durumda merkez = koselerin ortalamasi
  const par: Point[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 14, y: 6 }, { x: 4, y: 6 }];
  nearP(applyHomography(computeHomography(SQ, par)!, { x: 0.5, y: 0.5 }), { x: 7, y: 3 });
  const inv = invertHomography(H!)!;
  assert.ok(inv);
  for (const p of [{ x: 0.2, y: 0.7 }, { x: 0.9, y: 0.1 }]) nearP(applyHomography(inv, applyHomography(H!, p)), p);
});

test("computeHomography/invertHomography: tekil -> null", () => {
  const collinear: Point[] = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }];
  assert.equal(computeHomography(SQ, collinear), null);
  assert.equal(computeHomography(collinear, SQ), null);
  assert.equal(invertHomography([1, 2, 3, 2, 4, 6, 3, 6, 9]), null);
});

test("placeDesignCorners: donme 0 iken placeDesign ile ayni (iki hizalama)", () => {
  for (const alignV of ["top", "middle", "bottom"] as const) {
    const a = box({ alignV, alignH: "left" });
    const r = placeDesign(a, 1000, 2000, 200, 100, { alignH: "left", alignV });
    const c = placeDesignCorners(a, 1000, 2000, 200, 100)!;
    nearP(c[0], { x: r.x, y: r.y });
    nearP(c[1], { x: r.x + r.w, y: r.y });
    nearP(c[2], { x: r.x + r.w, y: r.y + r.h });
    nearP(c[3], { x: r.x, y: r.y + r.h });
  }
});

test("placeDesignCorners: 90 derece, kare olmayan gorselde piksel uzayinda doner", () => {
  // Gorsel 1000x500; kutu 0.2x0.4 -> 200x200 px, merkez (500,250). Tasarim 100x100 -> 200x200.
  const a = box({ x: 0.4, y: 0.3, w: 0.2, h: 0.4, rotation: 90 });
  const c = placeDesignCorners(a, 1000, 500, 100, 100)!;
  nearP(c[0], { x: 600, y: 150 });
  nearP(c[1], { x: 600, y: 350 });
  nearP(c[2], { x: 400, y: 350 });
  nearP(c[3], { x: 400, y: 150 });
  const d = placeDesignCorners(box({ rotation: 90 }), 1000, 2000, 200, 100)!;
  assert.ok(Math.abs(Math.hypot(d[1].x - d[0].x, d[1].y - d[0].y) - 400) < 1e-6);
});

test("placeDesignCorners: quad modunda tasarim koseleri quad icinde", () => {
  const quad: Quad = [{ x: 0.3, y: 0.2 }, { x: 0.7, y: 0.25 }, { x: 0.65, y: 0.6 }, { x: 0.32, y: 0.55 }];
  const a = box({ quad, ...quadBounds(quad) });
  const c = placeDesignCorners(a, 1000, 1000, 100, 100)!;
  assert.ok(c);
  const px = quad.map((p) => ({ x: p.x * 1000, y: p.y * 1000 }));
  for (const p of c) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a0 = px[i];
      const b0 = px[(i + 1) % 4];
      const cr = (b0.x - a0.x) * (p.y - a0.y) - (b0.y - a0.y) * (p.x - a0.x);
      if (Math.abs(cr) < 1e-6) continue; // kenar uzerindeki nokta
      if (sign === 0) sign = Math.sign(cr);
      assert.equal(Math.sign(cr), sign);
    }
  }
  // Kare tasarim "center": merkezi quad'in perspektif merkezine yakin, sol-ust kose TL ile ayni tarafta
  assert.ok(c[0].x >= px[0].x - 1e-6 && c[0].y >= px[0].y - 1e-6);
});

test("placeDesignCorners: dejenere girdi -> null", () => {
  assert.equal(placeDesignCorners(box(), 1000, 1000, 0, 10), null);
  assert.equal(placeDesignCorners(box(), 0, 1000, 10, 10), null);
  assert.equal(placeDesignCorners(box({ w: 0, h: 0 }), 1000, 1000, 10, 10), null);
  const bow: Quad = [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.6 }, { x: 0.6, y: 0.2 }, { x: 0.2, y: 0.6 }];
  assert.equal(placeDesignCorners(box({ quad: bow }), 1000, 1000, 10, 10), null);
});

test("isConvexQuad: konveks ok; bow-tie, dogrusal, konkav, cok kucuk reddedilir", () => {
  assert.equal(isConvexQuad(Q1), true);
  assert.equal(isConvexQuad([Q1[0], Q1[3], Q1[2], Q1[1]]), true); // ters sarim da tutarli
  assert.equal(isConvexQuad([{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.1 }, { x: 0.1, y: 0.5 }]), false);
  assert.equal(isConvexQuad([{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.7, y: 0.1 }]), false);
  assert.equal(isConvexQuad([{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.2, y: 0.2 }, { x: 0.1, y: 0.5 }]), false);
  assert.equal(isConvexQuad([{ x: 0.1, y: 0.1 }, { x: 0.11, y: 0.1 }, { x: 0.11, y: 0.11 }, { x: 0.1, y: 0.11 }]), false);
});

test("setQuadCorner: konveks hareket uygulanir, konkav hareket reddedilir, kirpilir", () => {
  const ok = setQuadCorner(Q1, 2, { x: 0.7, y: 0.7 });
  assert.deepEqual(ok[2], { x: 0.7, y: 0.7 });
  assert.equal(setQuadCorner(Q1, 2, { x: 0.3, y: 0.3 }), Q1); // icbukey -> orijinal
  assert.equal(setQuadCorner(Q1, 2, { x: 0.1, y: 0.1 }), Q1); // bow-tie -> orijinal
  assert.deepEqual(setQuadCorner(Q1, 1, { x: 9, y: -9 })[1], { x: 1.25, y: -0.25 });
});

test("moveQuad / quadBounds", () => {
  const m = moveQuad(Q1, 5, -5);
  near(Math.max(...m.map((p) => p.x)), 1.25);
  near(Math.min(...m.map((p) => p.y)), -0.25);
  near(m[1].x - m[0].x, 0.4);
  const b = quadBounds([{ x: -0.2, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 1.2, y: 0.5 }, { x: 0, y: 0.5 }]);
  assert.deepEqual(b, { x: 0, y: 0.1, w: 1, h: 0.4 });
});

test("rectToQuad -> placeDesignCorners, donmus dikdortgenle ayni", () => {
  const a = box({ x: 0.35, y: 0.3, w: 0.3, h: 0.3, rotation: 20 });
  const q = rectToQuad(a, 1000, 800);
  const viaRect = placeDesignCorners(a, 1000, 800, 300, 200)!;
  const viaQuad = placeDesignCorners({ ...a, rotation: undefined, quad: q, ...quadBounds(q) }, 1000, 800, 300, 200)!;
  for (let i = 0; i < 4; i++) nearP(viaRect[i], viaQuad[i], 1e-6);
});

test("rotationFromPointer / snapAngle / resetToRect", () => {
  const c = { x: 100, y: 100 };
  near(rotationFromPointer(c, { x: 100, y: 0 }), 0);
  near(rotationFromPointer(c, { x: 200, y: 100 }), 90);
  near(rotationFromPointer(c, { x: 0, y: 100 }), -90);
  near(Math.abs(rotationFromPointer(c, { x: 100, y: 200 })), 180);
  assert.equal(snapAngle(52), 45);
  assert.equal(snapAngle(-97, 15), -90);
  const r = resetToRect(box({ quad: Q1, rotation: 30, shading: 0.5 }));
  assert.ok(!("quad" in r) && !("rotation" in r));
  assert.equal(r.shading, 0.5);
  assert.equal(r.x, 0.3);
});

test("sanitizePrintAreas: eski JSON ayni cikar", () => {
  const cur = [{ id: "a", role: "front", x: 0.3, y: 0.2, w: 0.4, h: 0.4, alignH: "right", alignV: "bottom" }];
  assert.deepEqual(sanitizePrintAreas(cur), cur);
  assert.deepEqual(Object.keys(sanitizePrintAreas(cur)[0]).sort(), ["alignH", "alignV", "h", "id", "role", "w", "x", "y"]);
});

test("sanitizePrintAreas: yeni alanlar korunur / kirpilir / atilir", () => {
  const out = sanitizePrintAreas([
    { id: "a", role: "front", x: 0.3, y: 0.2, w: 0.4, h: 0.4, rotation: 190, shading: 2, warp: -1 },
    { id: "b", role: "back", x: 0.3, y: 0.2, w: 0.4, h: 0.4, rotation: "x", shading: NaN, warp: null },
  ]);
  assert.equal(out[0].rotation, -170);
  assert.equal(out[0].shading, 1);
  assert.equal(out[0].warp, 0);
  assert.ok(!("rotation" in out[1]) && !("shading" in out[1]) && !("warp" in out[1]) && !("quad" in out[1]));
});

test("sanitizePrintAreas: gecerli quad kirpilir, rect = sinir kutusu; kotu quad atilir", () => {
  const good = sanitizePrintAreas([
    {
      id: "a", role: "front", x: 0, y: 0, w: 1, h: 1,
      quad: [{ x: 0.2, y: 0.2 }, { x: 5, y: 0.25 }, { x: 0.9, y: 0.7 }, { x: 0.25, y: 0.6 }],
    },
  ])[0];
  assert.ok(good.quad);
  assert.equal(good.quad![1].x, 1.25);
  assert.deepEqual({ x: good.x, y: good.y, w: good.w, h: good.h }, quadBounds(good.quad!));
  const bad = [
    [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.1 }, { x: 0.1, y: 0.5 }], // bow-tie
    [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.5 }], // 3 nokta
    [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.5 }, { x: "a", y: 0.5 }],
    null,
  ];
  for (const quad of bad) {
    const r = sanitizePrintAreas([{ id: "a", role: "front", x: 0.3, y: 0.2, w: 0.4, h: 0.4, quad }])[0];
    assert.ok(!("quad" in r));
    assert.equal(r.x, 0.3);
  }
});

test("resizeRotatedRect: donme 0 iken resizeRect ile ayni", () => {
  const r = { x: 0.2, y: 0.2, w: 0.3, h: 0.3 };
  assert.deepEqual(resizeRotatedRect(r, "se", { x: 0.7, y: 0.6 }, 1000, 1000), resizeRect(r, "se", { x: 0.7, y: 0.6 }));
});

test("resizeRotatedRect: karsi kose dunya uzayinda sabit kalir", () => {
  const W = 1000;
  const H = 800;
  const orig = { x: 0.3, y: 0.3, w: 0.2, h: 0.2, rotation: 30 };
  const oc = { x: 0.4 * W, y: 0.4 * H };
  // Sabit kose: nw (se tutamaci suruklenirken)
  const anchorBefore = rotatePoint({ x: 0.3 * W, y: 0.3 * H }, oc, 30);
  const rect = resizeRotatedRect(orig, "se", { x: 0.6, y: 0.6 }, W, H);
  const nc = { x: (rect.x + rect.w / 2) * W, y: (rect.y + rect.h / 2) * H };
  const anchorAfter = rotatePoint({ x: rect.x * W, y: rect.y * H }, nc, 30);
  assert.ok(Math.abs(anchorBefore.x - anchorAfter.x) < 1e-6);
  assert.ok(Math.abs(anchorBefore.y - anchorAfter.y) < 1e-6);
});

test("resizeRotatedRect: en kucuk boyut korunur", () => {
  const rect = resizeRotatedRect({ x: 0.3, y: 0.3, w: 0.2, h: 0.2, rotation: 45 }, "se", { x: 0, y: 0 }, 500, 500);
  assert.ok(rect.w >= 0.03 - 1e-9 && rect.h >= 0.03 - 1e-9);
});

// --- Yerlesimler, boyut (full/mini), 6 yonlu hiza ---------------------------------------------

test("10 yerlesim: kimlikler ve MAX_PRINT_AREAS", () => {
  assert.deepEqual([...PRINT_ROLES], ["front", "back", "sleeve_right_inner", "sleeve_left_inner", "sleeve", "sleeve_left_outer", "collar", "pocket", "shoulder_right", "shoulder_left"]);
  assert.equal(MAX_PRINT_AREAS, 24);
  for (const r of PRINT_ROLES) {
    const b = defaultBoxForRole(r);
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 1 && b.y + b.h <= 1, r);
  }
});

test("eski align degerleri tasinir: top-center -> center/top, center -> center/middle, bos -> center/top", () => {
  assert.deepEqual(migrateAlign({ align: "top-center" }), { alignH: "center", alignV: "top" });
  assert.deepEqual(migrateAlign({ align: "center" }), { alignH: "center", alignV: "middle" });
  assert.deepEqual(migrateAlign({}), { alignH: "center", alignV: "top" });
  assert.deepEqual(migrateAlign({ alignH: "left", alignV: "bottom", align: "center" }), { alignH: "left", alignV: "bottom" });
  assert.deepEqual(migrateAlign({ alignH: "left" }), { alignH: "left", alignV: "middle" });
  assert.deepEqual(migrateAlign({ alignH: "nope", alignV: "nope", align: "center" }), { alignH: "center", alignV: "middle" });
  const out = sanitizePrintAreas([
    { id: "a", role: "front", x: 0.3, y: 0.2, w: 0.4, h: 0.4, align: "center" },
    { id: "b", role: "back", x: 0.3, y: 0.2, w: 0.4, h: 0.4, align: "top-center" },
  ]);
  assert.deepEqual([out[0].alignH, out[0].alignV, "align" in out[0]], ["center", "middle", false]);
  assert.deepEqual([out[1].alignH, out[1].alignV], ["center", "top"]);
});

test("size/miniScale: ayrisir, mini disinda yazilmaz, aralik kirpilir", () => {
  const base = { id: "a", role: "front", x: 0.3, y: 0.2, w: 0.4, h: 0.4, alignH: "center", alignV: "top" };
  const [full] = sanitizePrintAreas([{ ...base, size: "full", miniScale: 0.5 }]);
  assert.ok(!("size" in full) && !("miniScale" in full));
  const [mini] = sanitizePrintAreas([{ ...base, size: "mini" }]);
  assert.equal(mini.size, "mini");
  assert.ok(!("miniScale" in mini));
  assert.equal(sanitizePrintAreas([{ ...base, size: "mini", miniScale: 5 }])[0].miniScale, 0.8);
  assert.equal(sanitizePrintAreas([{ ...base, size: "mini", miniScale: 0.01 }])[0].miniScale, 0.15);
  assert.equal(areaMiniScale({}), DEFAULT_MINI_SCALE);
  assert.equal(DEFAULT_MINI_SCALE, 0.35);
  assert.ok(!("size" in sanitizePrintAreas([{ ...base, size: "huge" }])[0]));
});

test("sanitize: MAX_PRINT_AREAS kutuya kadar kabul, fazlasi atilir; kisi korunur", () => {
  const items = Array.from({ length: MAX_PRINT_AREAS }, (_, i) => ({ id: `b${i}`, role: PRINT_ROLES[i % PRINT_ROLES.length], x: 0.1, y: 0.1, w: 0.2, h: 0.2, person: "dad" }));
  assert.equal(sanitizePrintAreas([...items, { id: "x", role: "front", x: 0, y: 0, w: 0.2, h: 0.2 }]).length, MAX_PRINT_AREAS);
  assert.equal(sanitizePrintAreas([{ ...items[0], person: "x" }])[0].person, undefined);
  assert.equal(sanitizePrintAreas(items)[0].person, "dad");
});

test("placeDesign: 6 hiza (kutu 400x400 px, yatay tasarim 200x100 -> 400x200)", () => {
  const b = { x: 0.3, y: 0.1, w: 0.4, h: 0.2 }; // gorsel 1000x2000
  const at = (alignH: "left" | "center" | "right", alignV: "top" | "middle" | "bottom", d = [200, 100]) =>
    placeDesign(b, 1000, 2000, d[0], d[1], { alignH, alignV });
  near(at("center", "top").y, 200);
  near(at("center", "middle").y, 300);
  near(at("center", "bottom").y, 400);
  // dikey tasarim 100x200 -> 200x400: yatay hizalar
  near(at("left", "middle", [100, 200]).x, 300);
  near(at("center", "middle", [100, 200]).x, 400);
  near(at("right", "middle", [100, 200]).x, 500);
});

test("mini: tasarim kutunun yuzde 35 ine sigar; hiza kutuya gore", () => {
  const b = { x: 0.3, y: 0.1, w: 0.4, h: 0.2 }; // 400x400 px
  const r = placeDesign(b, 1000, 2000, 100, 100, { size: "mini", alignH: "center", alignV: "middle" });
  near(r.w, 140);
  near(r.h, 140);
  near(r.x, 300 + 130);
  near(r.y, 200 + 130);
  const tl = placeDesign(b, 1000, 2000, 100, 100, { size: "mini", alignH: "left", alignV: "top" });
  near(tl.x, 300);
  near(tl.y, 200);
  const br = placeDesign(b, 1000, 2000, 100, 100, { size: "mini", alignH: "right", alignV: "bottom", miniScale: 0.5 });
  near(br.w, 200);
  near(br.x + br.w, 700);
  near(br.y + br.h, 600);
  // oran kutudan farkliysa alt kutuya contain
  const wide = localPlacement(400, 400, 200, 100, { size: "mini" });
  near(wide.uw, 0.35);
  near(wide.uh, 0.175);
});

test("placeDesignCorners: mini + hiza, donmesiz == placeDesign", () => {
  const a = box({ size: "mini", alignH: "right", alignV: "bottom" });
  const r = placeDesign(a, 1000, 2000, 200, 100, { size: "mini", alignH: "right", alignV: "bottom" });
  const c = placeDesignCorners(a, 1000, 2000, 200, 100)!;
  nearP(c[0], { x: r.x, y: r.y });
  nearP(c[2], { x: r.x + r.w, y: r.y + r.h });
});

test("placeDesignCorners: hiza kutunun yerel cercevesinde, donmeyle birlikte doner", () => {
  // 1000x1000 gorsel; kutu 200x200 px merkez (500,500); mini %50 sag-ust (yerel), 90 derece saat yonu.
  const a = box({ x: 0.4, y: 0.4, w: 0.2, h: 0.2, rotation: 90, size: "mini", miniScale: 0.5, alignH: "right", alignV: "top" });
  const c = placeDesignCorners(a, 1000, 1000, 100, 100)!;
  // Donmesiz: 100x100 mini, x 500..600, y 400..500. 90 derece (merkez 500,500): (x,y)->(500-(y-500), 500+(x-500))
  nearP(c[0], { x: 600, y: 500 }); // TL (500,400)
  nearP(c[1], { x: 600, y: 600 }); // TR (600,400)
  nearP(c[2], { x: 500, y: 600 }); // BR (600,500)
  nearP(c[3], { x: 500, y: 500 }); // BL (500,500)
});

test("placeDesignCorners: quad modunda hiza birim kare icinde; homografiyle esler", () => {
  // Quad = kutu ile ayni dikdortgen: sonuc donmesiz kutuyla ayni olmali.
  const rect = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
  const quad: Quad = [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 0.6 }, { x: 0.2, y: 0.6 }];
  for (const [alignH, alignV] of [["left", "bottom"], ["right", "top"], ["center", "middle"]] as const) {
    const plain = placeDesignCorners(box({ ...rect, size: "mini", alignH, alignV }), 1000, 1000, 100, 200)!;
    const viaQuad = placeDesignCorners(box({ ...rect, quad, size: "mini", alignH, alignV }), 1000, 1000, 100, 200)!;
    for (let i = 0; i < 4; i++) nearP(viaQuad[i], plain[i]);
  }
  // Perspektif quad: sol-ust hiza -> tasarimin sol-ust kosesi quad'in sol-ust kosesine oturur.
  const persp: Quad = [{ x: 0.2, y: 0.2 }, { x: 0.7, y: 0.25 }, { x: 0.65, y: 0.6 }, { x: 0.25, y: 0.55 }];
  const c = placeDesignCorners(box({ quad: persp, size: "mini", alignH: "left", alignV: "top" }), 1000, 1000, 100, 100)!;
  nearP(c[0], { x: 200, y: 200 });
});
