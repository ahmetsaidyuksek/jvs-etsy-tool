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

test("title: keyword + product, local only, <= 140", () => {
  const t = buildAutoTitle({ keyword: "teacher valentine", product: "Shirt" });
  assert.ok(t.startsWith("Teacher Valentine Shirt"));
  assert.ok(!t.includes("Valentine Teacher"));
  assert.equal(t,"Teacher Valentine Shirt, Gift");
  assert.ok([...t].length <= AUTO_TITLE_MAX);
  const long = buildAutoTitle({ keyword: "x".repeat(60), product: "Shirt" });
  assert.ok([...long].length <= AUTO_TITLE_MAX);
  assert.equal(buildAutoTitle({ keyword: "", product: "Hoodie" }), "Hoodie, Gift");
  assert.equal(titleCase("gift for the teacher"), "Gift for the Teacher");
});

test("tags: existing first, library, keyword; <= 13, each <= 20, unique", () => {
  const tags = buildAutoTags({
    existing: ["My Tag"],
    library: ["comfort colors", "my tag", "this tag is way too long for etsy", ...Array.from({length:20},(_,i)=>"tag "+i)],
    keyword: "teacher valentine",
    product: "Shirt",
  });
  assert.equal(tags[0], "my tag");
  assert.equal(tags[1], "comfort colors");
  assert.ok(tags.length===AUTO_TAGS_MAX);
  assert.ok(tags.length <= AUTO_TAGS_MAX);
  assert.ok(tags.every((t) => [...t].length <= AUTO_TAG_LEN));
  assert.equal(new Set(tags).size, tags.length);
  assert.ok(!tags.includes("teacher valentine shirt")); // 23 karakter -> atlanir
});


test("section and library suggestions still work without market search",()=>{assert.deepEqual(buildAutoTags({existing:["my tag"],library:["comfort colors"],keyword:"teacher valentine",product:"Shirt"}),["my tag","comfort colors","teacher valentine"]);});
