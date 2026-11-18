import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_SHADING,
  DEFAULT_WARP,
  applyHomography,
  areaRotation,
  areaShading,
  areaWarp,
  clampRect,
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
  align: "top-center",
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
  for (const align of ["top-center", "center"] as const) {
    const a = box({ align });
    const r = placeDesign(a, 1000, 2000, 200, 100, align);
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
  const old = [{ id: "a", role: "front", x: 0.3, y: 0.2, w: 0.4, h: 0.4, align: "center" }];
  assert.deepEqual(sanitizePrintAreas(old), old);
  assert.deepEqual(Object.keys(sanitizePrintAreas(old)[0]).sort(), ["align", "h", "id", "role", "w", "x", "y"]);
});

test("sanitizePrintAreas: yeni alanlar korunur / kirpilir / atilir", () => {
  const out = sanitizePrintAreas([
    { id: "a", role: "front", x: 0.3, y: 0.2, w: 0.4, h: 0.4, align: "center", rotation: 190, shading: 2, warp: -1 },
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
      id: "a", role: "front", x: 0, y: 0, w: 1, h: 1, align: "center",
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
    const r = sanitizePrintAreas([{ id: "a", role: "front", x: 0.3, y: 0.2, w: 0.4, h: 0.4, align: "center", quad }])[0];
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
