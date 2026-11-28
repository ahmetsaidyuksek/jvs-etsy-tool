// Calistirma: npx --yes tsx@4.20.6 --test src/lib/bgclean/bgclean.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { binarizeAlpha, defaultSpeckMin, despeckle, erodeAlpha, fillSmallHoles, forEachComponent, removeAlphaNoise } from "./cleanup";
import { deltaE, unpremultiply } from "./color";
import { detectBackground } from "./detect";
import { removeColorKey } from "./keying";
import { applyMask, modelOutputToMask, rgbaToModelInput } from "./mask";
import { cleanImage, NeedsMaskError } from "./pipeline";
import { contentBox, cropImage } from "./trim";
import { DEFAULT_SETTINGS, type CleanSettings, type RgbaImage } from "./types";

type Px = [number, number, number, number];
const WHITE: Px = [255, 255, 255, 255];
const BLACK: Px = [0, 0, 0, 255];
const CLEAR: Px = [0, 0, 0, 0];

function make(w: number, h: number, fn: (x: number, y: number) => Px): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(fn(x, y), (y * w + x) * 4);
  return { width: w, height: h, data };
}
const px = (img: RgbaImage, x: number, y: number): Px => {
  const o = (y * img.width + x) * 4;
  return [img.data[o], img.data[o + 1], img.data[o + 2], img.data[o + 3]];
};
const alphaAt = (img: RgbaImage, x: number, y: number) => px(img, x, y)[3];
const settings = (o: Partial<CleanSettings> = {}): CleanSettings => ({ ...DEFAULT_SETTINGS, despeckle: false, ...o });

/** 30x30 beyaz zemin, ortada 20x20 siyah halka ("O"), ici 8x8 beyaz delik. */
const letterO = () =>
  make(30, 30, (x, y) => {
    const inOuter = x >= 5 && x < 25 && y >= 5 && y < 25;
    const inHole = x >= 11 && x < 19 && y >= 11 && y < 19;
    return inOuter && !inHole ? BLACK : WHITE;
  });

test("algilama: seffaf, duz zemin, karmasik", () => {
  const transparent = make(20, 20, (x, y) => (x > 5 && x < 15 && y > 5 && y < 15 ? BLACK : CLEAR));
  assert.equal(detectBackground(transparent.data, 20, 20).kind, "transparent");

  const solid = detectBackground(letterO().data, 30, 30);
  assert.equal(solid.kind, "solid");
  assert.deepEqual(solid.color, { r: 255, g: 255, b: 255 });

  // kenari seffaf olmayan ama %2+ seffaf pikseli olan gorsel (ic delikler) -> seffaf
  const holey = make(20, 20, (x, y) => (x >= 8 && x < 12 && y >= 8 && y < 12 ? CLEAR : x === 0 ? [255, 0, 0, 255] : [0, 0, (x * 37 + y * 91) % 256, 255]));
  assert.equal(detectBackground(holey.data, 20, 20).kind, "transparent");

  const noise = make(40, 40, (x, y) => [(x * 53 + y * 17) % 256, (x * 29 + y * 71) % 256, (x * 11 + y * 97) % 256, 255]);
  assert.equal(detectBackground(noise.data, 40, 40).kind, "complex");
});

test("algilama: kenarin %95'i tek renk degilse duz zemin degil", () => {
  const img = make(40, 40, (x, y) => (y === 0 && x < 10 ? [200, 30, 30, 255] : WHITE));
  // 10/156 kenar pikseli farkli -> %93.6 beyaz -> duz degil
  assert.notEqual(detectBackground(img.data, 40, 40).kind, "solid");
});

test("renk anahtari: yalnizca kenara bagli bolge silinir, harf ici korunur", () => {
  const img = letterO();
  const n = removeColorKey(img, { key: { r: 255, g: 255, b: 255 }, tolerance: 14, removeEnclosed: false, decontaminate: false });
  assert.equal(alphaAt(img, 0, 0), 0);
  assert.equal(alphaAt(img, 2, 15), 0);
  assert.equal(alphaAt(img, 15, 15), 255, "delik korunmali");
  assert.equal(alphaAt(img, 6, 6), 255);
  assert.equal(n, 30 * 30 - 20 * 20);
});

test("renk anahtari: removeEnclosed delikleri de siler", () => {
  const img = letterO();
  const n = removeColorKey(img, { key: { r: 255, g: 255, b: 255 }, tolerance: 14, removeEnclosed: true, decontaminate: false });
  assert.equal(alphaAt(img, 15, 15), 0);
  assert.equal(alphaAt(img, 6, 6), 255);
  assert.equal(n, 30 * 30 - 20 * 20 + 64);
});

test("renk anahtari: tolerans disindaki renk silinmez, icindeki silinir", () => {
  const img = make(10, 10, (x) => (x < 5 ? [250, 250, 250, 255] : [200, 200, 200, 255]));
  removeColorKey(img, { key: { r: 255, g: 255, b: 255 }, tolerance: 10, removeEnclosed: false, decontaminate: false });
  assert.equal(alphaAt(img, 0, 5), 0);
  assert.equal(alphaAt(img, 9, 5), 255);
});

test("kenar rengi cozme: yari karisik piksel yari saydam ve koyu olur", () => {
  // beyaz | gri(128, karisim) | siyah x3
  const img = make(8, 4, (x) => (x < 3 ? WHITE : x === 3 ? [128, 128, 128, 255] : BLACK));
  removeColorKey(img, { key: { r: 255, g: 255, b: 255 }, tolerance: 8, removeEnclosed: false, decontaminate: true });
  const [r, , , a] = px(img, 3, 2);
  assert.ok(a > 100 && a < 190, `alfa ${a}`);
  assert.ok(r < 40, `renk koyu olmali, r=${r}`);
  assert.equal(alphaAt(img, 5, 2), 255);
  assert.deepEqual(px(img, 6, 2), BLACK);
});

test("unpremultiply matematigi", () => {
  const K = { r: 255, g: 255, b: 255 };
  const F = { r: 40, g: 80, b: 120 };
  const a = 0.5;
  const p = { r: a * F.r + (1 - a) * K.r, g: a * F.g + (1 - a) * K.g, b: a * F.b + (1 - a) * K.b };
  assert.deepEqual(unpremultiply(p, K, a), F);
  assert.deepEqual(unpremultiply(F, K, 1), F);
  assert.deepEqual(unpremultiply(F, K, 0), F);
  // kirpma
  assert.deepEqual(unpremultiply({ r: 0, g: 0, b: 0 }, K, 0.5), { r: 0, g: 0, b: 0 });
  assert.ok(deltaE({ r: 255, g: 255, b: 255 }, { r: 0, g: 0, b: 0 }) > 99);
  assert.equal(deltaE(K, K), 0);
});

test("alfa gurultusu esigin altinda sifirlanir", () => {
  const img = make(3, 1, (x) => [10, 10, 10, [5, 12, 200][x]]);
  assert.equal(removeAlphaNoise(img, 12), 1);
  assert.deepEqual([alphaAt(img, 0, 0), alphaAt(img, 1, 0), alphaAt(img, 2, 0)], [0, 12, 200]);
});

test("leke temizleme: kucuk parcalar silinir, sayi ve maske dogru, buyuk parca kalir", () => {
  const img = make(40, 40, (x, y) => {
    if (x >= 10 && x < 30 && y >= 10 && y < 30) return BLACK; // 400 px
    if ((x === 2 && y === 2) || (x === 35 && y === 4)) return BLACK; // 1 px lekeler
    if (x >= 3 && x < 5 && y >= 35 && y < 37) return BLACK; // 4 px leke
    return CLEAR;
  });
  const mask = new Uint8Array(40 * 40);
  const r = despeckle(img, 10, mask);
  assert.deepEqual(r, { components: 3, pixels: 6 });
  assert.equal(alphaAt(img, 2, 2), 0);
  assert.equal(alphaAt(img, 20, 20), 255);
  assert.equal(mask.reduce((a, b) => a + b, 0), 6);
  assert.equal(mask[2 * 40 + 2], 1);
});

test("leke temizleme: capraz komsu 8-baglantili sayilir", () => {
  const img = make(6, 6, (x, y) => (x === y && x < 3 ? BLACK : CLEAR));
  assert.equal(despeckle(img, 3).components, 0); // 3 pikselik capraz cizgi tek parca, esik 3 -> korunur
  assert.equal(despeckle(img, 4).components, 1);
});

test("kucuk delikleri doldur: kapali (varsayilan) kalir, acik ise kucuk delik dolar, buyuk ve kenar deligi kalir", () => {
  const build = () =>
    make(40, 40, (x, y) => {
      const body = x >= 5 && x < 35 && y >= 5 && y < 35;
      const small = x >= 8 && x < 10 && y >= 8 && y < 10; // 4 px delik
      const big = x >= 15 && x < 27 && y >= 15 && y < 27; // 144 px delik
      return body && !small && !big ? BLACK : CLEAR;
    });
  const off = cleanImage(build(), settings({ trim: false, fillHoles: false }), null);
  assert.equal(alphaAt(off.image, 8, 8), 0);
  assert.equal(off.stats.holesFilled, 0);

  const img = build();
  const filled = fillSmallHoles(img, 10);
  assert.equal(filled, 1);
  assert.equal(alphaAt(img, 8, 8), 255);
  assert.equal(alphaAt(img, 20, 20), 0, "buyuk delik (harf ici) kalmali");
  assert.equal(alphaAt(img, 0, 0), 0, "dis bosluk kenara bagli: dolmaz");

  const on = cleanImage(build(), settings({ trim: false, fillHoles: true, holeMaxPx: 10 }), null);
  assert.equal(on.stats.holesFilled, 1);
  assert.equal(alphaAt(on.image, 8, 8), 255);
});

test("erime: kenardan 1 piksel alfa siler", () => {
  const img = make(7, 7, (x, y) => (x >= 1 && x < 6 && y >= 1 && y < 6 ? BLACK : CLEAR));
  erodeAlpha(img, 1);
  assert.equal(alphaAt(img, 1, 3), 0);
  assert.equal(alphaAt(img, 2, 3), 255);
  erodeAlpha(img, 1);
  assert.equal(alphaAt(img, 2, 3), 0);
  assert.equal(alphaAt(img, 3, 3), 255);
});

test("alfa ikiliye cevrilir (%50)", () => {
  const img = make(4, 1, (x) => [1, 2, 3, [0, 127, 128, 255][x]]);
  binarizeAlpha(img);
  assert.deepEqual([0, 1, 2, 3].map((x) => alphaAt(img, x, 0)), [0, 0, 255, 255]);
});

test("kirpma: sinir kutusu tam, bosluk yok, cozunurluk korunur", () => {
  const img = make(20, 15, (x, y) => (x >= 4 && x <= 9 && y >= 3 && y <= 6 ? [9, 8, 7, 255] : CLEAR));
  const box = contentBox(img, 12);
  assert.deepEqual(box, { x: 4, y: 3, width: 6, height: 4 });
  const cropped = cropImage(img, box!);
  assert.equal(cropped.width, 6);
  assert.equal(cropped.height, 4);
  assert.deepEqual(px(cropped, 0, 0), [9, 8, 7, 255]);
  assert.deepEqual(px(cropped, 5, 3), [9, 8, 7, 255]);
  assert.equal(contentBox(make(5, 5, () => CLEAR), 12), null);
  // esik: alfasi esigin altindaki soluk piksel sinira girmez
  const faint = make(5, 5, (x, y) => (x === 2 && y === 2 ? BLACK : x === 4 ? [0, 0, 0, 10] : CLEAR));
  assert.deepEqual(contentBox(faint, 12), { x: 2, y: 2, width: 1, height: 1 });
});

test("hat: duz zemin + leke + kirpma uctan uca; girdi degismez", () => {
  const src = make(50, 50, (x, y) => {
    if (x >= 20 && x < 30 && y >= 20 && y < 30) return BLACK;
    if (x === 3 && y === 3) return BLACK; // leke
    return WHITE;
  });
  const before = new Uint8ClampedArray(src.data);
  const r = cleanImage(src, { ...DEFAULT_SETTINGS, speckMinPx: 5 }, null);
  assert.deepEqual(src.data, before);
  assert.equal(r.stats.mode, "solid");
  assert.equal(r.stats.specksRemoved, 1);
  assert.equal(r.stats.speckPixels, 1);
  assert.deepEqual([r.stats.width, r.stats.height], [10, 10]);
  assert.deepEqual(r.stats.bbox, { x: 20, y: 20, width: 10, height: 10 });
  assert.deepEqual(r.stats.bgColor, { r: 255, g: 255, b: 255 });
  assert.equal(r.speckMask![3 * 50 + 3], 1);
});

test("hat: zaten seffaf girdi 'otomatik'te sadece temizler+kirpar; trim kapaliysa boyut ayni", () => {
  const src = make(30, 30, (x, y) => (x >= 10 && x < 20 && y >= 10 && y < 20 ? BLACK : x === 1 && y === 1 ? [0, 0, 0, 5] : CLEAR));
  const r = cleanImage(src, DEFAULT_SETTINGS, null);
  assert.equal(r.stats.mode, "cleanOnly");
  assert.deepEqual([r.stats.width, r.stats.height], [10, 10]);
  const keep = cleanImage(src, { ...DEFAULT_SETTINGS, trim: false }, null);
  assert.deepEqual([keep.stats.width, keep.stats.height], [30, 30]);
});

test("hat: karmasik mod maske ister; maske alfa olarak (bilineer) uygulanir", () => {
  const src = make(8, 8, () => [10, 20, 30, 255]);
  assert.throws(() => cleanImage(src, { ...DEFAULT_SETTINGS, mode: "complex" }, null), NeedsMaskError);
  // 2x2 maske: sol yarisi 255, sag yarisi 0
  const mask = new Uint8Array([255, 0, 255, 0]);
  const r = cleanImage(src, { ...DEFAULT_SETTINGS, mode: "complex", despeckle: false, trim: false }, { data: mask, width: 2, height: 2 });
  assert.equal(alphaAt(r.image, 0, 4), 255);
  assert.equal(alphaAt(r.image, 7, 4), 0);
  const mid = alphaAt(r.image, 3, 4);
  assert.ok(mid > 0 && mid < 255);
  const img = make(4, 4, () => [1, 1, 1, 200]);
  applyMask(img, new Uint8Array([255]), 1, 1);
  assert.equal(alphaAt(img, 2, 2), 200);
});

test("model girdisi ve cikti -> maske", () => {
  const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 0, 0, 0, 0, 255, 255, 0, 0, 255]);
  const t = rgbaToModelInput(rgba, 2);
  assert.equal(t.length, 12);
  // beyaz piksel: (1-0.485)/1
  assert.ok(Math.abs(t[0] - (1 - 0.485)) < 1e-5);
  // seffaf piksel beyaz sayilir
  assert.ok(Math.abs(t[1] - t[0]) < 1e-6);
  // olasilik cikti: min-max normalize
  assert.deepEqual(Array.from(modelOutputToMask([0, 0.5, 1.0])), [0, 128, 255]);
  assert.deepEqual(Array.from(modelOutputToMask([0.5, 0.5])), [0, 0]);
  // logit cikti: sigmoid
  assert.deepEqual(Array.from(modelOutputToMask([-20, 0, 20])), [0, 128, 255]);
});

test("bilesen etiketleme: buyuk goruntude yinelemesiz (yigin tasmaz) ve O(n)", () => {
  const w = 2000;
  const h = 2000;
  const on = new Uint8Array(w * h).fill(1); // tek dev bilesen
  let count = 0;
  let size = 0;
  forEachComponent(w, h, on, 8, (c) => {
    count++;
    size = c.count;
  });
  assert.equal(count, 1);
  assert.equal(size, w * h);
});

test("varsayilan leke esigi goruntu boyutuyla olceklenir", () => {
  assert.equal(defaultSpeckMin(4000, 4000), 320);
  assert.equal(defaultSpeckMin(10, 10), 4);
  assert.equal(defaultSpeckMin(20000, 20000), 2000);
});
