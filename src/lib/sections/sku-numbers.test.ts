import { test } from "node:test";
import assert from "node:assert/strict";
import { nextFreeSkuNumber, pickFreeSkuNumbers } from "./code";

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

test("boş bölüm 1'den başlar", () => {
  assert.deepEqual(pickFreeSkuNumbers([], 3), [1, 2, 3]);
  assert.equal(nextFreeSkuNumber([]), 1);
});

test("örnek: 1-10 var, 7 silinmiş → önce 7, sonra 11", () => {
  const used = range(1, 10).filter((n) => n !== 7);
  assert.deepEqual(pickFreeSkuNumbers(used, 1), [7]);
  assert.deepEqual(pickFreeSkuNumbers(used, 2), [7, 11]);
  assert.equal(nextFreeSkuNumber(used), 7);
  assert.equal(nextFreeSkuNumber([...used, 7]), 11);
});

test("birden çok boşluk küçükten büyüğe doldurulur", () => {
  assert.deepEqual(pickFreeSkuNumbers([1, 3, 6], 5), [2, 4, 5, 7, 8]);
});

test("baştaki boşluk: 1 silinmişse 1 verilir", () => {
  assert.deepEqual(pickFreeSkuNumbers([2, 3], 2), [1, 4]);
});

test("geçersiz ve tekrarlı numaralar yok sayılır", () => {
  assert.deepEqual(pickFreeSkuNumbers([0, -1, 2, 2, 1.5], 2), [1, 3]);
});
