// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/vector/vector.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { binarizeAlpha, detectBackgroundColor, hasTransparency, removeBackground, toSilhouette } from "./background";
import { baseNameOf, vectorFileName } from "./filenames";
import { DEFAULT_SETTINGS, buildTracerOptions, clampColors, fitInside, pdfPageSize, traceSize, type VectorSettings } from "./options";
import { ensureSvgSize, parseSvgSize, svgStats, tidySvg } from "./svg";
import { traceImage } from "./trace-core";

/** w x h, tum pikseller `bg`; `paint` ile boyanir. */
function image(w: number, h: number, bg: [number, number, number, number], paint?: (x: number, y: number) => [number, number, number, number] | null) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = paint?.(x, y) ?? bg;
      data.set(c, (y * w + x) * 4);
    }
  return { width: w, height: h, data };
}

test("dosya adi: kaynak adindan _vector + uzanti", () => {
  assert.equal(vectorFileName("CHR-0001 - 1.png", "svg"), "CHR-0001 - 1_vector.svg");
  assert.equal(vectorFileName("CHR-0001 - 2 - arka.PNG", "pdf"), "CHR-0001 - 2 - arka_vector.pdf");
  assert.equal(vectorFileName("C:\\x\\a/b/kedi.v2.jpeg", "png"), "kedi.v2_vector.png");
  assert.equal(vectorFileName("a:b*c?.png", "svg", "test"), "abc_vector_test.svg");
  assert.equal(baseNameOf("..."), "tasarim");
  assert.equal(baseNameOf(""), "tasarim");
  assert.equal(baseNameOf("  a   b .webp"), "a b");
});

test("onayar -> izleyici secenekleri: Logo daha duzgun, Detayli daha ayrintili", () => {
  const s = (preset: VectorSettings["preset"]) => buildTracerOptions({ ...DEFAULT_SETTINGS, preset }, false);
  assert.ok(s("logo").pathomit > s("balanced").pathomit && s("balanced").pathomit > s("detailed").pathomit);
  assert.ok(s("logo").ltres > s("balanced").ltres && s("balanced").ltres > s("detailed").ltres);
  assert.equal(s("detailed").blurradius, 0);
  assert.equal(s("balanced").strokewidth, 0);
  assert.equal(s("balanced").viewbox, true);
});

test("renk sayisi: sinirlanir, seffaflik icin +1, tek renkte sabit palet", () => {
  assert.equal(clampColors(1), 2);
  assert.equal(clampColors(99), 32);
  assert.equal(clampColors(NaN), 8);
  assert.equal(buildTracerOptions({ ...DEFAULT_SETTINGS, colors: 8 }, false).numberofcolors, 8);
  assert.equal(buildTracerOptions({ ...DEFAULT_SETTINGS, colors: 8 }, true).numberofcolors, 9);
  const mono = buildTracerOptions({ ...DEFAULT_SETTINGS, singleColor: true }, true);
  assert.equal(mono.numberofcolors, 2);
  assert.equal(mono.colorsampling, 0);
  assert.equal(mono.pal?.length, 2);
});

test("izleme boyutu: 2500 ustu kucultulur, x2 yalnizca kucuk girdide", () => {
  assert.deepEqual(traceSize(5000, 2500, false), { width: 2500, height: 1250, scale: 0.5, downscaled: true, upscaled: false });
  assert.equal(traceSize(5000, 2500, true).upscaled, false);
  assert.equal(traceSize(600, 400, true).width, 1200);
  assert.equal(traceSize(600, 400, false).width, 600);
  assert.equal(traceSize(2000, 1000, true).scale, 1);
});

test("PNG sigdirma ve PDF sayfa boyutu", () => {
  assert.deepEqual(fitInside(2000, 1000), { width: 4000, height: 2000, x: 0, y: 1000 });
  assert.deepEqual(fitInside(1000, 4000), { width: 1000, height: 4000, x: 1500, y: 0 });
  const p = pdfPageSize(3000, 1500);
  assert.ok(Math.abs(p.width - 13.3333) < 0.001 && Math.abs(p.height - 6.6667) < 0.001);
});

test("arka plan algilama: kenarin baskin rengi", () => {
  const white = image(20, 20, [255, 255, 255, 255], (x, y) => (x > 5 && x < 15 && y > 5 && y < 15 ? [200, 20, 20, 255] : null));
  assert.deepEqual(detectBackgroundColor(white.data, 20, 20), { r: 255, g: 255, b: 255 });
  const black = image(20, 20, [0, 0, 0, 255]);
  assert.deepEqual(detectBackgroundColor(black.data, 20, 20), { r: 0, g: 0, b: 0 });
});

test("arka plan algilama: seffaf kenar veya kenara tasan tasarimda null", () => {
  const clear = image(20, 20, [0, 0, 0, 0], (x, y) => (x > 5 && x < 15 && y > 5 && y < 15 ? [200, 20, 20, 255] : null));
  assert.equal(detectBackgroundColor(clear.data, 20, 20), null);
  // kenarin her kosesi farkli renk: baskin yok
  const noisy = image(20, 20, [0, 0, 0, 255], (x, y) => [(x * 13) % 256, (y * 29) % 256, (x * y) % 256, 255]);
  assert.equal(detectBackgroundColor(noisy.data, 20, 20), null);
  assert.equal(detectBackgroundColor(new Uint8ClampedArray(4), 1, 1), null);
});

test("arka plan kaldirma: toleransli pikseller seffaflasir, tasarim kalir", () => {
  const img = image(10, 10, [250, 250, 250, 255], (x, y) => (x === 5 && y === 5 ? [10, 10, 200, 255] : x === 1 ? [245, 252, 250, 255] : null));
  const removed = removeBackground(img.data, { r: 255, g: 255, b: 255 });
  assert.equal(removed, 99);
  assert.equal(img.data[(5 * 10 + 5) * 4 + 3], 255);
  assert.equal(hasTransparency(img.data), true);
});

test("alfa ikiliye iner; siluet: koyu on plan siyah, acik arka plan seffaf", () => {
  const a = new Uint8ClampedArray([1, 2, 3, 127, 1, 2, 3, 128]);
  binarizeAlpha(a);
  assert.deepEqual([a[3], a[7]], [0, 255]);
  const img = image(2, 1, [255, 255, 255, 255], (x) => (x === 0 ? [20, 20, 20, 255] : null));
  toSilhouette(img.data);
  assert.deepEqual(Array.from(img.data), [0, 0, 0, 255, 0, 0, 0, 0]);
});

test("SVG yardimcilari: boyut, sadelestirme, istatistik", () => {
  const raw = '<svg viewBox="0 0 40 20" version="1.1" xmlns="http://www.w3.org/2000/svg" ><path fill="rgb(1,2,3)" stroke="rgb(1,2,3)" stroke-width="0" opacity="1" d="M0 0"/><path fill="rgb(1,2,3)" d="M1 1"/><path fill="rgb(9,9,9)" d="M2 2"/></svg>';
  assert.deepEqual(parseSvgSize(raw), { width: 40, height: 20 });
  assert.deepEqual(parseSvgSize('<svg width="10px" height="5">'), { width: 10, height: 5 });
  assert.equal(parseSvgSize("<div/>"), null);
  const sized = ensureSvgSize(raw, 40, 20);
  assert.match(sized, /^<svg width="40" height="20" viewBox="0 0 40 20"/);
  const tidy = tidySvg(sized);
  assert.ok(!tidy.includes("stroke-width") && !tidy.includes("opacity"));
  assert.deepEqual(svgStats(tidy), { paths: 3, colors: 2, bytes: new TextEncoder().encode(tidy).length });
});

test("izleme (imagetracerjs): iki renkli gorsel, arka plan kaldirilir, SVG gecerli", () => {
  const img = image(60, 40, [255, 255, 255, 255], (x, y) => (x >= 15 && x < 45 && y >= 10 && y < 30 ? [200, 30, 30, 255] : null));
  const out = traceImage(img, { ...DEFAULT_SETTINGS, colors: 2 });
  assert.deepEqual(out.info.background, { r: 255, g: 255, b: 255 });
  assert.deepEqual(parseSvgSize(out.svg), { width: 60, height: 40 });
  const stats = svgStats(out.svg);
  assert.ok(stats.paths >= 1);
  assert.ok(/fill="rgb\((19\d|20\d),(2\d|3\d),(2\d|3\d)\)"/.test(out.svg));
  assert.ok(!out.svg.includes("opacity"));
  assert.ok(!out.svg.includes('opacity="0"'));
});

test("izleme: tek renk modu siyah siluet verir", () => {
  const img = image(40, 40, [255, 255, 255, 255], (x, y) => (x >= 10 && x < 30 && y >= 10 && y < 30 ? [30, 80, 200, 255] : null));
  // renkli ama koyu olmayan sekil: arka plan kaldirma on plani bulur
  const out = traceImage(img, { ...DEFAULT_SETTINGS, singleColor: true });
  const stats = svgStats(out.svg);
  assert.equal(stats.colors, 1);
  assert.ok(out.svg.includes("rgb(0,0,0)"));
});
