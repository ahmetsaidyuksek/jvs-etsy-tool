import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isPlaceholderTitle, scoreSeo, seoBand, titleWords, type SeoInput } from "./score";

const good: SeoInput = {
  title: "Retro Sunset Graphic Tee Comfort Colors Shirt Vintage Beach Summer Gift for Surfer Unisex Cotton",
  description: "Soft garment-dyed tee with a retro sunset print. ".repeat(10),
  tags: ["sunset shirt", "retro tee", "beach gift", "surfer tee", "vintage shirt", "summer tee", "comfort colors", "graphic tee", "unisex tee", "cotton shirt", "gift for him", "boho shirt", "ocean tee"],
  imageCount: 10,
  hasVideo: true,
  attributeCount: 3,
  materialCount: 1,
  priceCents: 2999,
  sku: "SUN-0001",
  translations: { present: 1, expected: 1 },
};

describe("SEO puanı", () => {
  test("eksiksiz ilan 100 alır ve öneri çıkmaz", () => {
    const r = scoreSeo(good);
    assert.equal(r.score, 100);
    assert.equal(r.band, "good");
    assert.deepEqual(r.suggestions, []);
  });

  test("SKU-only başlık büyük ceza: ilk öneri titlePlaceholder; boş ilan <50", () => {
    const r = scoreSeo({ ...good, title: "CHR-0001", sku: "CHR-0001" });
    assert.ok(r.score < 80, String(r.score));
    assert.equal(r.suggestions[0].key, "titlePlaceholder");
    const bare = scoreSeo({ ...good, title: "CHR-0001", tags: [], description: "", imageCount: 1, translations: { present: 0, expected: 1 } });
    assert.ok(bare.score < 50, String(bare.score));
    assert.equal(bare.band, "poor");
  });

  test("placeholder tespiti: SKU, kod, yalnız {sku}", () => {
    assert.equal(isPlaceholderTitle("CHR-0001"), true);
    assert.equal(isPlaceholderTitle("hal-0007", "HAL-0007"), true);
    assert.equal(isPlaceholderTitle("{sku}"), true);
    assert.equal(isPlaceholderTitle("{sku} - {section}"), true);
    assert.equal(isPlaceholderTitle(""), true);
    assert.equal(isPlaceholderTitle("Retro Sunset Tee"), false);
  });

  test("başlık uzunluğu: 140 üstü uyarı, kısa başlık uyarı, ideal aralık temiz", () => {
    const long = scoreSeo({ ...good, title: "word ".repeat(40) });
    assert.ok(long.suggestions.some((s) => s.key === "titleLong" && s.vars.max === 140));
    const short = scoreSeo({ ...good, title: "Retro Sunset Tee Shirt Gift" });
    assert.ok(short.suggestions.some((s) => s.key === "titleShort"));
    assert.ok(!scoreSeo(good).suggestions.some((s) => s.key === "titleShort"));
  });

  test("etiketler: 13 hedefi, tekrar ve uzunluk", () => {
    assert.ok(scoreSeo({ ...good, tags: [] }).suggestions.some((s) => s.key === "tagsMissing"));
    const few = scoreSeo({ ...good, tags: good.tags.slice(0, 5) });
    assert.ok(few.suggestions.some((s) => s.key === "tagsFew" && s.vars.count === 5));
    const dup = scoreSeo({ ...good, tags: [...good.tags.slice(0, 12), "RETRO TEE"] });
    assert.ok(dup.suggestions.some((s) => s.key === "tagsDuplicate"));
    const long = scoreSeo({ ...good, tags: [...good.tags.slice(0, 12), "a very long tag that exceeds twenty"] });
    assert.ok(long.suggestions.some((s) => s.key === "tagsLong"));
  });

  test("etiket-başlık örtüşmesi: hiçbiri başlıkla ilgili değilse öneri", () => {
    const r = scoreSeo({ ...good, tags: good.tags.map((_, i) => `zzz${i}x`) });
    assert.ok(r.suggestions.some((s) => s.key === "tagsNoTitleOverlap"));
    assert.deepEqual(titleWords("The Retro Sun & Sea"), ["retro", "sun", "sea"]);
  });

  test("açıklama: kısa, boş ve yalnız şablon kodu ile başlayan", () => {
    assert.ok(scoreSeo({ ...good, description: "" }).suggestions.some((s) => s.key === "descriptionEmpty"));
    assert.ok(scoreSeo({ ...good, description: "Short text." }).suggestions.some((s) => s.key === "descriptionShort"));
    const code = scoreSeo({ ...good, description: "{sku} {colors} {sizes} {price} ".repeat(20) });
    assert.ok(code.suggestions.some((s) => s.key === "descriptionOpening"));
    assert.ok(!scoreSeo(good).suggestions.some((s) => s.key === "descriptionOpening"));
  });

  test("görseller: <5 çok az, 5-9 daha fazla önerilir", () => {
    assert.ok(scoreSeo({ ...good, imageCount: 2 }).suggestions.some((s) => s.key === "imagesFew"));
    const mid = scoreSeo({ ...good, imageCount: 7 });
    assert.ok(mid.suggestions.some((s) => s.key === "imagesMore"));
    assert.ok(mid.score < 100 && mid.score > scoreSeo({ ...good, imageCount: 2 }).score);
  });

  test("bilinmeyen (null) ölçütler puanı düşürmez", () => {
    const imported = scoreSeo({ ...good, hasVideo: null, attributeCount: null, translations: null });
    assert.equal(imported.score, 100);
    assert.ok(!imported.parts.some((p) => ["video", "attributes", "translations"].includes(p.id)));
  });

  test("video, özellik, malzeme, fiyat, çeviri önerileri", () => {
    const keys = scoreSeo({ ...good, hasVideo: false, attributeCount: 0, materialCount: 0, priceCents: 0, translations: { present: 0, expected: 1 } }).suggestions.map((s) => s.key);
    for (const k of ["videoMissing", "attributesMissing", "materialsMissing", "priceMissing", "translationsMissing"]) assert.ok(keys.includes(k as never), k);
  });

  test("öneriler kaybedilen puana göre sıralı; bantlar", () => {
    const r = scoreSeo({ ...good, title: "CHR-0001", tags: [], hasVideo: false });
    const lost = r.suggestions.map((s) => s.lost);
    assert.deepEqual(lost, [...lost].sort((a, b) => b - a));
    assert.equal(seoBand(49), "poor");
    assert.equal(seoBand(50), "ok");
    assert.equal(seoBand(80), "good");
  });
});
