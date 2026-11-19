// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/search/normalize.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { groupHits, matchStatic, normalizeTr, queryTokens, rank, scoreText, type SearchHit } from "./normalize";

describe("normalizeTr", () => {
  test("Turkce harfler ve buyuk/kucuk harf", () => {
    assert.equal(normalizeTr("İSTANBUL ŞEKER Ğüzel ÇÖP ıspanak"), "istanbul seker guzel cop ispanak");
    assert.equal(normalizeTr("  Çok   Güzel  "), "cok guzel");
    assert.equal(normalizeTr(null), "");
    assert.equal(normalizeTr("Café"), "cafe");
  });
  test("queryTokens bosluga gore boler", () => {
    assert.deepEqual(queryTokens("  Cadılar  BAYRAMI "), ["cadilar", "bayrami"]);
  });
});

describe("scoreText / rank", () => {
  test("tam > onek > kelime basi > icerir > ikincil; tum parcalar gerekli", () => {
    const t = queryTokens("hal");
    const exact = scoreText(t, "HAL");
    const prefix = scoreText(t, "Halloween");
    const word = scoreText(t, "Big Hal Shirt");
    const inner = scoreText(t, "Rehalar");
    const second = scoreText(t, "Baslik", ["hal-0001"]);
    assert.ok(exact > prefix && prefix > word && word > inner && inner > second && second > 0);
    assert.equal(scoreText(queryTokens("hal xyz"), "Halloween"), 0);
    assert.ok(scoreText(queryTokens("hal ween"), "Halloween") > 0);
  });
  test("Turkce duyarsiz eslesme: 'sirt' -> 'Şirt', 'ISIK' -> 'ışık'", () => {
    assert.ok(scoreText(queryTokens("sirt"), "Şirt Baskı") > 0);
    assert.ok(scoreText(queryTokens("ISIK"), "ışık") > 0);
    assert.ok(scoreText(queryTokens("İZMİR"), "izmir tişört") > 0);
  });
  test("rank: sirali, limitli, esitlikte kisa baslik once", () => {
    const items = [
      { item: "c", primary: "Halloween Cat Shirt" },
      { item: "a", primary: "Halloween" },
      { item: "z", primary: "Unrelated" },
      { item: "b", primary: "Halloween Cat" },
    ];
    assert.deepEqual(rank("hallo", items, 8), ["a", "b", "c"]);
    assert.deepEqual(rank("hallo", items, 2), ["a", "b"]);
    assert.deepEqual(rank("a", [], 5), []);
    assert.deepEqual(rank("   ", items, 5), []);
  });
  test("ikincil alanlar (Etsy SKU / ilan no) ile bulunur", () => {
    const items = [{ item: "x", primary: "Baslik", secondary: ["HAL-0001-CC", "123456789"] }];
    assert.deepEqual(rank("123456", items, 5), ["x"]);
    assert.deepEqual(rank("hal-0001", items, 5), ["x"]);
  });
});

describe("statik girisler ve gruplama", () => {
  const entries = [
    { id: "a1", group: "action" as const, title: "Tasarım Yükle", href: "/tasarim-yukle", keywords: ["yukle"] },
    { id: "p1", group: "page" as const, title: "Günlük", href: "/gunluk" },
  ];
  test("matchStatic anahtar kelimeyle ve aksansiz bulur", () => {
    assert.deepEqual(matchStatic("tasarim", entries, 8).map((h) => h.id), ["a1"]);
    assert.deepEqual(matchStatic("gunluk", entries, 8).map((h) => h.id), ["p1"]);
    assert.deepEqual(matchStatic("zzz", entries, 8), []);
  });
  test("groupHits sabit sirada ve bos gruplar olmadan", () => {
    const hits: SearchHit[] = [
      { id: "l", group: "listing", title: "L", href: "/listings/l" },
      { id: "s", group: "section", title: "S", href: "/bolumler/s" },
    ];
    assert.deepEqual(groupHits(hits).map((g) => g.group), ["section", "listing"]);
  });
});
