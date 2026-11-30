import assert from "node:assert/strict";
import { test } from "node:test";
import { detectPrintArea, roleForViewLabel } from "./detect";

const SIZE = 400;
// Yerel tisort sekli (merkeze gore): govde 120x170, kollar ustte 200 genislige kadar yamuk.
const TORSO_HALF_W = 60;
const TORSO_TOP = -90;
const TORSO_BOTTOM = 80;

function inTee(lx: number, ly: number): boolean {
  if (Math.abs(lx) <= TORSO_HALF_W && ly >= TORSO_TOP && ly <= TORSO_BOTTOM) return true;
  // kol: ust kenar genis (100), alt kenar govdede (60); yukseklik TORSO_TOP..TORSO_TOP+55
  const t = (ly - TORSO_TOP) / 55;
  if (t >= 0 && t <= 1) {
    const half = 100 - 40 * t;
    if (Math.abs(lx) <= half) return true;
  }
  return false;
}

type Px = [number, number, number, number];
function makeImage(opts: { bg: Px; fg: Px; angleDeg?: number; blank?: boolean; noise?: boolean }): Uint8ClampedArray {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const a = ((opts.angleDeg ?? 0) * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = x - SIZE / 2;
      const dy = y - SIZE / 2;
      // gorsel -> yerel (saat yonunde `angle` donmus sekil icin ters donme)
      const lx = dx * c + dy * s;
      const ly = -dx * s + dy * c;
      const inside = !opts.blank && inTee(lx, ly);
      const px = inside ? opts.fg : opts.bg;
      const n = opts.noise ? Math.round((((x * 7 + y * 13) % 5) - 2) * 1.5) : 0;
      const i = (y * SIZE + x) * 4;
      data[i] = px[0] + n;
      data[i + 1] = px[1] + n;
      data[i + 2] = px[2] + n;
      data[i + 3] = px[3];
    }
  }
  return data;
}

/** Kutu merkezini yerel (govde) cerceveye cevirir. */
function localCenter(box: { x: number; y: number; w: number; h: number }, angleDeg: number) {
  const a = (angleDeg * Math.PI) / 180;
  const dx = (box.x + box.w / 2) * SIZE - SIZE / 2;
  const dy = (box.y + box.h / 2) * SIZE - SIZE / 2;
  return { lx: dx * Math.cos(a) + dy * Math.sin(a), ly: -dx * Math.sin(a) + dy * Math.cos(a) };
}

function checkFront(angle: number, res: ReturnType<typeof detectPrintArea>) {
  assert.ok(res.ok, res.reason);
  assert.ok(Math.abs(res.rotationDeg - angle) <= 3, `donme ${res.rotationDeg} ~ ${angle}`);
  const { lx, ly } = localCenter(res.box, res.rotationDeg);
  assert.ok(Math.abs(lx) <= 8, `yatay merkez ${lx}`);
  const halfW = (res.box.w * SIZE) / 2;
  const halfH = (res.box.h * SIZE) / 2;
  assert.ok(halfW <= TORSO_HALF_W, "kutu govdeden genis");
  assert.ok(ly - halfH >= TORSO_TOP - 3 && ly + halfH <= TORSO_BOTTOM + 3, `kutu govde icinde degil ${ly}`);
  assert.ok(ly - halfH > TORSO_TOP + 5, "kutu yakanin altinda olmali");
  assert.ok(res.confidence >= 0.5, `guven ${res.confidence}`);
}

test("acik tisort beyaz arka planda", () => {
  const res = detectPrintArea(makeImage({ bg: [255, 255, 255, 255], fg: [200, 70, 70, 255] }), SIZE, SIZE);
  checkFront(0, res);
});

test("acik gri tisort + gurultu", () => {
  const res = detectPrintArea(makeImage({ bg: [250, 250, 250, 255], fg: [170, 170, 175, 255], noise: true }), SIZE, SIZE);
  checkFront(0, res);
});

test("15 derece donmus tisort", () => {
  const res = detectPrintArea(makeImage({ bg: [255, 255, 255, 255], fg: [60, 90, 200, 255], angleDeg: 15 }), SIZE, SIZE);
  checkFront(15, res);
});

test("-15 derece donmus tisort", () => {
  const res = detectPrintArea(makeImage({ bg: [255, 255, 255, 255], fg: [60, 90, 200, 255], angleDeg: -15 }), SIZE, SIZE);
  checkFront(-15, res);
});

test("koyu tisort acik arka planda", () => {
  const res = detectPrintArea(makeImage({ bg: [235, 235, 230, 255], fg: [25, 25, 30, 255] }), SIZE, SIZE);
  checkFront(0, res);
});

test("seffaf arka planli PNG", () => {
  const res = detectPrintArea(makeImage({ bg: [0, 0, 0, 0], fg: [20, 120, 60, 255] }), SIZE, SIZE);
  checkFront(0, res);
});

test("buyuk gorsel kucultulerek islenir", () => {
  const big = 1200;
  const data = new Uint8ClampedArray(big * big * 4).fill(255);
  const k = big / SIZE;
  for (let y = 0; y < big; y++) {
    for (let x = 0; x < big; x++) {
      if (inTee(x / k - SIZE / 2, y / k - SIZE / 2)) {
        const i = (y * big + x) * 4;
        data[i] = 40;
        data[i + 1] = 40;
        data[i + 2] = 40;
      }
    }
  }
  checkFront(0, detectPrintArea(data, big, big));
});

test("bos gorsel: guven dusuk", () => {
  const res = detectPrintArea(makeImage({ bg: [255, 255, 255, 255], fg: [0, 0, 0, 255], blank: true }), SIZE, SIZE);
  assert.ok(res.confidence < 0.5);
  assert.equal(res.ok, false);
});

test("kareyi neredeyse tamamen kaplayan nesne: guven dusuk", () => {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
  for (let y = 4; y < SIZE - 4; y++) {
    for (let x = 4; x < SIZE - 4; x++) {
      const i = (y * SIZE + x) * 4;
      data[i] = 30;
      data[i + 1] = 30;
      data[i + 2] = 30;
    }
  }
  const res = detectPrintArea(data, SIZE, SIZE);
  assert.ok(res.confidence < 0.5, `guven ${res.confidence}`);
});

test("gorunum etiketinden rol", () => {
  assert.equal(roleForViewLabel("Ön"), "front");
  assert.equal(roleForViewLabel("Front"), "front");
  assert.equal(roleForViewLabel("Arka"), "back");
  assert.equal(roleForViewLabel("back view"), "back");
  assert.equal(roleForViewLabel("Kol"), null);
  assert.equal(roleForViewLabel("Sleeve"), null);
  assert.equal(roleForViewLabel(""), "front");
});

test("manken fotografi: desenli zemin, ten rengi boyun -> kutu boyun hizasinda, yakanin altinda, duz", () => {
  const W = 400;
  const H = 300;
  const data = new Uint8ClampedArray(W * H * 4);
  const neckCx = 210;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // desenli zemin (duz degil): seritler
      let px: [number, number, number] = [(x * 3) % 200, 120 + ((y * 5) % 90), (x + y) % 160];
      const dx = x - neckCx;
      if (y >= 40 && y < 70 && Math.abs(dx) <= 22) px = [222, 170, 138]; // boyun (ten)
      if (y >= 70 && Math.abs(dx) <= 80 + (y < 120 ? 30 : 0)) px = [40, 60, 130]; // tisort (kollar ustte)
      const i = (y * W + x) * 4;
      data[i] = px[0];
      data[i + 1] = px[1];
      data[i + 2] = px[2];
      data[i + 3] = 255;
    }
  }
  const res = detectPrintArea(data, W, H);
  assert.ok(res.ok, res.reason);
  assert.equal(res.rotationDeg, 0);
  const cx = (res.box.x + res.box.w / 2) * W;
  assert.ok(Math.abs(cx - neckCx) <= 6, `yatay merkez ${cx}`);
  assert.ok(res.box.y * H > 72, `yakanin altinda ${res.box.y * H}`);
  assert.ok(res.box.w * W < 160 && res.box.w * W > 50, `genislik ${res.box.w * W}`);
});
