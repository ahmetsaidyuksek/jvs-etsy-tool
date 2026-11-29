import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTO_TAG_LEN, AUTO_TAGS_MAX, AUTO_TITLE_MAX, buildAutoTags, buildAutoTitle, productWord, sectionKeyword, titleCase } from "./auto-copy-core";

test("section keyword strips codes, numbers and brackets", () => {
  assert.equal(sectionKeyword("Teacher Valentine (TV)"), "teacher valentine");
  assert.equal(sectionKeyword("HAL01 - Retro Halloween 2026"), "retro halloween");
  assert.equal(sectionKeyword("Mama_Bear"), "mama bear");
  assert.equal(sectionKeyword(""), "");
});

test("product word from catalog garment / profile name", () => {
  assert.equal(productWord("Hoodie"), "Hoodie");
  assert.equal(productWord("Sweatshirt"), "Sweatshirt");
  assert.equal(productWord("T-Shirt", "Comfort Colors 1717 Tee"), "Shirt");
  assert.equal(productWord(null, "Gildan 18500 Hoodie"), "Hoodie");
  assert.equal(productWord("Long Sleeve"), "Long Sleeve Shirt");
});

test("title: keyword + product, competitor phrases without repeats, <= 140", () => {
  const t = buildAutoTitle({ keyword: "teacher valentine", product: "Shirt", phrases: ["valentine teacher", "teacher gift", "valentines day shirt", "cute heart", "school staff"] });
  assert.ok(t.startsWith("Teacher Valentine Shirt"));
  assert.ok(!t.includes("Valentine Teacher"));
  assert.ok(t.includes("Teacher Gift"));
  assert.ok([...t].length <= AUTO_TITLE_MAX);
  const long = buildAutoTitle({ keyword: "x".repeat(60), product: "Shirt", phrases: Array.from({ length: 20 }, (_, i) => `phrase number ${i} extra`) });
  assert.ok([...long].length <= AUTO_TITLE_MAX);
  assert.equal(buildAutoTitle({ keyword: "", product: "Hoodie", phrases: [] }), "Hoodie, Gift");
  assert.equal(titleCase("gift for the teacher"), "Gift for the Teacher");
});

test("tags: existing first, library, keyword, competitor; <= 13, each <= 20, unique", () => {
  const tags = buildAutoTags({
    existing: ["My Tag"],
    library: ["comfort colors", "my tag"],
    keyword: "teacher valentine",
    product: "Shirt",
    competitor: ["valentines day", "teacher shirt", "this tag is way too long for etsy", "teacher valentine", ...Array.from({ length: 20 }, (_, i) => `tag ${i}`)],
  });
  assert.equal(tags[0], "my tag");
  assert.equal(tags[1], "comfort colors");
  assert.ok(tags.includes("teacher valentine"));
  assert.ok(tags.length <= AUTO_TAGS_MAX);
  assert.ok(tags.every((t) => [...t].length <= AUTO_TAG_LEN));
  assert.equal(new Set(tags).size, tags.length);
  assert.ok(!tags.includes("teacher valentine shirt")); // 23 karakter -> atlanir
});
