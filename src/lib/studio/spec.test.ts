import { test } from "node:test";
import assert from "node:assert/strict";
import { autoSamples, personalizationInstructions, placeholderOf, placeholdersOf, sampleLabel } from "./spec-core";

test("placeholders: explicit, derived from label, de-duplicated", () => {
  assert.equal(placeholderOf({ label: "İsim" }), "NAME");
  assert.equal(placeholderOf({ label: "Yıl" }), "YEAR");
  assert.equal(placeholderOf({ label: "Tarih" }), "DATE");
  assert.equal(placeholderOf({ label: "Takım sloganı" }), "CUSTOM TEXT");
  assert.equal(placeholderOf({ label: "x", placeholder: " pet name! " }), "PET NAME");
  assert.deepEqual(placeholdersOf([{ label: "Name" }, { label: "Kid name" }, { label: "Year" }]), ["NAME", "NAME 2", "YEAR"]);
});

test("auto samples for editor previews", () => {
  const fields = [
    { label: "Name", example: "Emma", maxChars: 6, required: true },
    { label: "Year", example: "", maxChars: 4, required: true },
  ];
  const s = autoSamples(fields, 3, 2026);
  assert.equal(s.length, 3);
  assert.equal(s[0].NAME, "Emma");
  assert.equal(s[0].YEAR, "2026");
  assert.ok(s.every((x) => x.NAME.length <= 6));
  assert.equal(new Set(s.map((x) => x.NAME)).size, 3);
  assert.equal(sampleLabel(s[0]), "Emma · 2026");
});

test("personalization instructions list each field", () => {
  assert.equal(personalizationInstructions([]), "");
  const s = personalizationInstructions([{ label: "Name", example: "Emma", maxChars: 12, required: true }, { label: "Year", example: "", maxChars: 4, required: false }]);
  assert.match(s, /^Please enter:/);
  assert.match(s, /- Name: max 12 characters \(e\.g\. Emma\)/);
  assert.match(s, /- Year \(optional\): max 4 characters/);
});
