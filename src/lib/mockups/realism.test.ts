import assert from "node:assert/strict";
import { test } from "node:test";
import { applyHomography, computeHomography, type Point, type Quad } from "./geometry";
import {
  SHADE_MAX,
  SHADE_MIN,
  affineFromTriangles,
  applyShading,
  boxBlur,
  buildMesh,
  expandTriangle,
  gradientAt,
  luminanceFromRgba,
  meshSizeFor,
  robustGradientMax,
  sampleDisplacement,
  triangleArea,
  weightedMean,
} from "./realism";

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

test("luminanceFromRgba: Rec.709", () => {
  const l = luminanceFromRgba(new Uint8ClampedArray([255, 255, 255, 255, 255, 0, 0, 255, 0, 0, 0, 255]));
  near(l[0], 1, 1e-5);
  near(l[1], 0.2126, 1e-5);
  near(l[2], 0, 1e-9);
});

test("boxBlur: sabit goruntu degismez", () => {
  const src = new Float32Array(20 * 15).fill(0.4);
  const out = boxBlur(src, 20, 15, 3, 3);
  for (const v of out) near(v, 0.4, 1e-5);
});

test("boxBlur: toplam korunur (sinirdan uzak darbe)", () => {
  const w = 41;
  const h = 41;
  const src = new Float32Array(w * h);
  src[20 * w + 20] = 100;
  const out = boxBlur(src, w, h, 2, 3);
  let sum = 0;
  for (const v of out) sum += v;
  near(sum, 100, 1e-3);
  assert.ok(out[20 * w + 20] < 100);
  assert.equal(src[20 * w + 20], 100); // girdi degismez
});

test("weightedMean: alfa agirlikli", () => {
  const lum = new Float32Array([1, 0]);
  const rgba = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 0]);
  near(weightedMean(lum, rgba), 1);
  const rgba2 = new Uint8ClampedArray([0, 0, 0, 100, 0, 0, 0, 100]);
  near(weightedMean(lum, rgba2), 0.5);
  assert.equal(weightedMean(lum, new Uint8ClampedArray(8)), 0);
});

test("applyShading: shading=0 ve duzgun parlaklik kimlik", () => {
  const base = [200, 100, 50, 255, 10, 20, 30, 128];
  const a = new Uint8ClampedArray(base);
  applyShading(a, new Float32Array([0.9, 0.1]), 0.5, 0);
  assert.deepEqual(Array.from(a), base);
  const b = new Uint8ClampedArray(base);
  applyShading(b, new Float32Array([0.5, 0.5]), 0.5, 1);
  assert.deepEqual(Array.from(b), base);
});

test("applyShading: koyu piksel koyulasir, acik aciklasir, alfa sabit, sinirlar", () => {
  const a = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
  applyShading(a, new Float32Array([0.25, 0.75]), 0.5, 1);
  assert.ok(a[0] < 100 && a[4] > 100);
  assert.equal(a[3], 255);
  near(a[0], 50, 1);
  // sinirlar: cok koyu -> 0.25, cok acik -> 1.6
  const c = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
  applyShading(c, new Float32Array([0, 1]), 0.1, 1);
  near(c[0], 100 * SHADE_MIN, 1);
  near(c[4], 100 * SHADE_MAX, 1);
  // seffaf piksele dokunulmaz
  const d = new Uint8ClampedArray([100, 100, 100, 0]);
  applyShading(d, new Float32Array([0]), 0.5, 1);
  assert.equal(d[0], 100);
});

test("displacement: warp=0 (scale=0) sifir; rampada gradyan yonu dogru", () => {
  const w = 30;
  const h = 20;
  const ramp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ramp[y * w + x] = x * 0.01; // x yonunde artar
  const g = gradientAt(ramp, w, h, 15, 10, 1);
  near(g.x, 0.01, 1e-6);
  near(g.y, 0, 1e-6);
  const z = sampleDisplacement(ramp, w, h, 15, 10, 0, 5);
  assert.deepEqual(z, { x: 0, y: 0 });
  const d = sampleDisplacement(ramp, w, h, 15, 10, 100, 5);
  assert.ok(d.x > 0);
  near(d.y, 0, 1e-9);
  // maxMag kirpar
  const big = sampleDisplacement(ramp, w, h, 15, 10, 1e6, 2);
  near(Math.hypot(big.x, big.y), 2, 1e-9);
});

test("robustGradientMax: rampada gradyan buyuklugu, tabanli", () => {
  const w = 40;
  const h = 40;
  const ramp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ramp[y * w + x] = x * 0.01;
  const m = robustGradientMax(ramp, w, h, { x0: 2, y0: 2, x1: 38, y1: 38 });
  assert.ok(m >= 0.0099 && m <= 0.0125, String(m));
  assert.ok(robustGradientMax(new Float32Array(w * h), w, h, { x0: 0, y0: 0, x1: w, y1: h }) > 0);
});

test("affineFromTriangles: 3 noktayi tam esler", () => {
  const src: Point[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
  const dst: Point[] = [{ x: 5, y: 7 }, { x: 25, y: 12 }, { x: -3, y: 30 }];
  const m = affineFromTriangles(src, dst);
  assert.ok(m);
  const [a, b, c, d, e, f] = m;
  src.forEach((p, i) => {
    near(a * p.x + c * p.y + e, dst[i].x, 1e-9);
    near(b * p.x + d * p.y + f, dst[i].y, 1e-9);
  });
  assert.equal(affineFromTriangles([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }], dst), null);
});

test("buildMesh: ofsetsiz tepeler homografi esleme uzerinde, koseler dogru", () => {
  const corners: Quad = [{ x: 10, y: 20 }, { x: 210, y: 30 }, { x: 190, y: 160 }, { x: 0, y: 150 }];
  const mesh = buildMesh(corners, 8);
  assert.ok(mesh);
  const H = computeHomography([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], corners)!;
  for (let k = 0; k < mesh.x.length; k++) {
    const p = applyHomography(H, { x: mesh.u[k], y: mesh.v[k] });
    near(mesh.x[k], p.x, 1e-6);
    near(mesh.y[k], p.y, 1e-6);
  }
  near(mesh.x[0], 10);
  near(mesh.y[0], 20);
  near(mesh.x[8], 210);
  near(mesh.x[mesh.x.length - 1], 190);
  assert.equal(mesh.tris.length, 8 * 8 * 6);
  // ofset eklenir
  const moved = buildMesh(corners, 4, () => ({ x: 1, y: -2 }))!;
  const base = buildMesh(corners, 4)!;
  near(moved.x[3] - base.x[3], 1);
  near(moved.y[3] - base.y[3], -2);
  // dejenere
  assert.equal(buildMesh([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], 4), null);
});

test("meshSizeFor: 12..24 arasi", () => {
  assert.equal(meshSizeFor(50), 12);
  assert.equal(meshSizeFor(2000), 24);
  const mid = meshSizeFor(375);
  assert.ok(mid > 12 && mid < 24);
});

test("expandTriangle: alan buyur, merkez sabit", () => {
  const t: Point[] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
  const e = expandTriangle(t, 0.6);
  assert.ok(triangleArea(e) > triangleArea(t));
  const cx = (e[0].x + e[1].x + e[2].x) / 3;
  near(cx, 10 / 3, 1e-9);
  // her kenar ~0.6 px disarida: ic yaricap farki
  const inr = (q: Point[]) => {
    const per = Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y) + Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y) + Math.hypot(q[0].x - q[2].x, q[0].y - q[2].y);
    return (2 * triangleArea(q)) / per;
  };
  near(inr(e) - inr(t), 0.6, 1e-9);
  assert.deepEqual(expandTriangle(t, 0), t);
});
