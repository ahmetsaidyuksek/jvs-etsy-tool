// Calistirma: npx -y tsx@4.20.6 --test src/lib/mockup/preselect.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { filterKnownIds, mockupHref, parseSkuIdsParam } from "./preselect";

test("skus parametresi ayrilir, temizlenir, tekrarsiz olur", () => {
  assert.deepEqual(parseSkuIdsParam("a1,b2, a1 ,c_3"), ["a1", "b2", "c_3"]);
  assert.deepEqual(parseSkuIdsParam(["a1", "b2,c3"]), ["a1", "b2", "c3"]);
  assert.deepEqual(parseSkuIdsParam(undefined), []);
  assert.deepEqual(parseSkuIdsParam(",,"), []);
});

test("gecersiz kimlikler atilir; uzunluk sinirlanir", () => {
  assert.deepEqual(parseSkuIdsParam("ok,../x,a b,<script>,fine-1"), ["ok", "fine-1"]);
  assert.equal(parseSkuIdsParam(Array.from({ length: 200 }, (_, i) => `id${i}`).join(",")).length, 50);
  assert.deepEqual(parseSkuIdsParam("x".repeat(65)), []);
});

test("bilinmeyen kimlikler yok sayilir", () => {
  assert.deepEqual(filterKnownIds(["b", "zzz", "a"], ["a", "b", "c"]), ["b", "a"]);
});

test("mockupHref", () => {
  assert.equal(mockupHref("sec1", ["a", "b"]), "/mockup?section=sec1&skus=a%2Cb");
  assert.equal(mockupHref("sec1", []), "/mockup?section=sec1");
});
