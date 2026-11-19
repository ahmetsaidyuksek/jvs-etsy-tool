import assert from "node:assert/strict";
import { test } from "node:test";
import { appendLibraryTags, cleanTagSet, mergeLibraryTags, parseTagSet, validateTagSet } from "./library";

test("cleanTagSet: kucuk harf, kirpma, gecersiz ve tekrar atma", () => {
  assert.deepEqual(cleanTagSet(["  Retro Shirt ", "retro shirt", "GIFT", "bad!tag", "", "x".repeat(21)]), ["retro shirt", "gift"]);
});

test("cleanTagSet: en fazla 13", () => {
  const many = Array.from({ length: 20 }, (_, i) => `tag ${i}`);
  assert.equal(cleanTagSet(many).length, 13);
});

test("mergeLibraryTags: bolum etiketleri once, buyuk/kucuk harfsiz tekrarsiz, 13 ile sinirli", () => {
  assert.deepEqual(mergeLibraryTags(["Halloween", "spooky"], ["SPOOKY", "tee", "gift"]), ["halloween", "spooky", "tee", "gift"]);
  const sec = Array.from({ length: 10 }, (_, i) => `s${i}`);
  const prof = Array.from({ length: 10 }, (_, i) => `p${i}`);
  const merged = mergeLibraryTags(sec, prof);
  assert.equal(merged.length, 13);
  assert.deepEqual(merged.slice(0, 10), sec);
});

test("mergeLibraryTags: bos girdi", () => {
  assert.deepEqual(mergeLibraryTags([], []), []);
});

test("appendLibraryTags: mevcutlar korunur, tekrarlar atlanir, 13 asilmaz", () => {
  const r = appendLibraryTags(["Gift", "tee"], ["gift", "halloween", "spooky"]);
  assert.deepEqual(r.tags, ["Gift", "tee", "halloween", "spooky"]);
  assert.deepEqual(r.added, ["halloween", "spooky"]);
  assert.equal(r.skippedForLimit, 0);

  const existing = Array.from({ length: 12 }, (_, i) => `e${i}`);
  const full = appendLibraryTags(existing, ["a1", "a2", "a3"]);
  assert.equal(full.tags.length, 13);
  assert.deepEqual(full.added, ["a1"]);
  assert.equal(full.skippedForLimit, 2);
});

test("appendLibraryTags: dolu listeye ekleme yapmaz", () => {
  const existing = Array.from({ length: 13 }, (_, i) => `e${i}`);
  const r = appendLibraryTags(existing, ["new tag"]);
  assert.deepEqual(r.tags, existing);
  assert.equal(r.skippedForLimit, 1);
});

test("validateTagSet: Etsy kurallari", () => {
  assert.equal(validateTagSet(["ok tag", "another"]), null);
  assert.match(validateTagSet(["x".repeat(21)]) ?? "", /20 karakter/);
  assert.match(validateTagSet(["a", "A"]) ?? "", /benzersiz/);
  assert.match(validateTagSet(Array.from({ length: 14 }, (_, i) => `t${i}`)) ?? "", /13/);
  assert.match(validateTagSet(["bad!"]) ?? "", /yalnızca/);
});

test("parseTagSet: bozuk JSON bos doner", () => {
  assert.deepEqual(parseTagSet('["a","b"]'), ["a", "b"]);
  assert.deepEqual(parseTagSet("{bad"), []);
  assert.deepEqual(parseTagSet(null), []);
  assert.deepEqual(parseTagSet('[1,"a"]'), ["a"]);
});
