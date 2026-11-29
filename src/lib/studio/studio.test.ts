import { test } from "node:test";
import assert from "node:assert/strict";
import type { RgbaImage } from "@/lib/imgtrim/trim";
import { cleanupImage, detectKey, DEFAULT_CLEANUP, keyOut, removeSpecks } from "./cleanup";
import { buildPromptUser, imagePrompt, parsePromptDrafts, personalizationInstructions, variantEditPrompt, VARIANT_BG } from "./prompt-core";
import { imageCost, promptBatchCost, supportsSize } from "./pricing";

/** w x h, zemin rengi, ortada kare (renk), istege bagli tekil leke pikselleri */
function canvas(w: number, h: number, bg: number[], square: { x: number; y: number; s: number; c: number[] } | null, specks: [number, number][] = []): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) data.set([bg[0], bg[1], bg[2], 255], p * 4);
  if (square) for (let y = square.y; y < square.y + square.s; y++) for (let x = square.x; x < square.x + square.s; x++) data.set([...square.c, 255], (y * w + x) * 4);
  for (const [x, y] of specks) data.set([10, 10, 10, 255], (y * w + x) * 4);
  return { width: w, height: h, data };
}
const alphaAt = (img: RgbaImage, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];

test("detectKey finds the flat background", () => {
  assert.deepEqual(detectKey(canvas(20, 20, [255, 255, 255], { x: 5, y: 5, s: 6, c: [0, 0, 0] })), [255, 255, 255]);
  assert.deepEqual(detectKey(canvas(20, 20, [255, 0, 255], null)), [255, 0, 255]);
});

test("keyOut removes the background, keeps artwork; outerOnly keeps enclosed key color", () => {
  const img = canvas(30, 30, [255, 255, 255], { x: 10, y: 10, s: 10, c: [20, 20, 20] });
  // ic delik (zemin rengi) karenin ortasinda
  img.data.set([255, 255, 255, 255], (15 * 30 + 15) * 4);
  const a = { ...img, data: new Uint8ClampedArray(img.data) };
  keyOut(a, [255, 255, 255], 38, 40, false);
  assert.equal(alphaAt(a, 0, 0), 0);
  assert.equal(alphaAt(a, 12, 12), 255);
  assert.equal(alphaAt(a, 15, 15), 0);
  const b = { ...img, data: new Uint8ClampedArray(img.data) };
  keyOut(b, [255, 255, 255], 38, 40, true);
  assert.equal(alphaAt(b, 0, 0), 0);
  assert.equal(alphaAt(b, 15, 15), 255);
});

test("removeSpecks deletes small islands only", () => {
  const img = canvas(40, 40, [0, 0, 0], { x: 10, y: 10, s: 12, c: [200, 50, 50] }, [[2, 2], [30, 35]]);
  keyOut(img, [0, 0, 0], 20, 1, false);
  // keyOut on black also clears the 10,10,10 specks; re-add opaque specks
  img.data.set([200, 200, 200, 255], (2 * 40 + 2) * 4);
  img.data.set([200, 200, 200, 255], (35 * 40 + 30) * 4);
  const r = removeSpecks(img, 5);
  assert.deepEqual(r, { specks: 2, pixels: 2 });
  assert.equal(alphaAt(img, 2, 2), 0);
  assert.equal(alphaAt(img, 15, 15), 255);
});

test("cleanupImage: key + specks + trim to artwork", () => {
  const img = canvas(50, 40, [255, 0, 255], { x: 20, y: 10, s: 8, c: [30, 120, 200] });
  img.data.set([20, 20, 20, 255], (2 * 50 + 2) * 4);
  const { image, report } = cleanupImage(img, DEFAULT_CLEANUP);
  assert.equal(image.width, 8);
  assert.equal(image.height, 8);
  assert.equal(report.specks, 1);
  assert.ok(report.trimmed);
  // kaynak degismedi
  assert.equal(alphaAt(img, 0, 0), 255);
});

test("prompt parsing tolerates code fences and bad items", () => {
  const raw = '```json\n[{"title":"Retro Teacher","prompt":"A retro sunset with an apple and pencil, groovy lettering","style":"retro","text":"Teach Love Inspire","placement":"front"},{"prompt":"x"},{"title":"No Text","prompt":"Minimal line art of a coffee cup with steam hearts","placement":"chest"}]\n```';
  const d = parsePromptDrafts(raw);
  assert.equal(d.length, 2);
  assert.equal(d[0].text, "Teach Love Inspire");
  assert.equal(d[1].placement, "front");
  assert.deepEqual(parsePromptDrafts("not json"), []);
});

test("user prompt includes spec parts and personalization", () => {
  const u = buildPromptUser({
    keyword: "family reunion",
    count: 50,
    styles: ["retro"],
    audience: "",
    includeText: true,
    textHint: "",
    notes: "",
    spec: { name: "Front+Back", kind: "multi", parts: [{ placement: "front", note: "small pocket logo" }, { placement: "back", note: "large" }], fields: [], promptNotes: "" },
  });
  assert.match(u, /Number of distinct design prompts: 20/);
  assert.match(u, /front \(small pocket logo\); back \(large\)/);
  const p = buildPromptUser({ keyword: "name shirt", count: 3, styles: [], audience: "kids", includeText: false, textHint: "", notes: "", spec: { name: "Name", kind: "personal", parts: [], fields: [{ label: "Name", example: "Emma", maxChars: 12, required: true }], promptNotes: "" } });
  assert.match(p, /NAME \(Name, buyer types up to 12 characters\)/);
  assert.match(personalizationInstructions([{ label: "Name", example: "Emma", maxChars: 12, required: true }]), /Name: max 12 characters \(e\.g\. Emma\)/);
});

test("image prompt sets variant inks and flat background", () => {
  assert.match(imagePrompt("A cat", "dark", ""), /#FFFFFF/);
  assert.match(imagePrompt("A cat", "light", "MEOW"), /#000000[\s\S]*|spelled exactly: "MEOW"/);
  assert.match(variantEditPrompt("neutral"), new RegExp(VARIANT_BG.neutral.hex));
});

test("pricing helpers", () => {
  assert.equal(imageCost("gemini-nano-banana-2.1", "2K"), 0.0504);
  assert.ok(supportsSize("gemini-nano-banana-2.1", "4K"));
  assert.ok(!supportsSize("gemini-2.5-flash-image", "4K"));
  assert.ok(promptBatchCost("gemini-3.5-flash-lite", 10) < 0.01);
});

import { autoSamples, placeholderOf, placeholdersOf, sampleEditPrompt, sampleLabel } from "./prompt-core";

test("placeholders: explicit, derived from label, de-duplicated", () => {
  assert.equal(placeholderOf({ label: "İsim" }), "NAME");
  assert.equal(placeholderOf({ label: "Yıl" }), "YEAR");
  assert.equal(placeholderOf({ label: "Tarih" }), "DATE");
  assert.equal(placeholderOf({ label: "Takım sloganı" }), "CUSTOM TEXT");
  assert.equal(placeholderOf({ label: "x", placeholder: " pet name! " }), "PET NAME");
  assert.deepEqual(placeholdersOf([{ label: "Name" }, { label: "Kid name" }, { label: "Year" }]), ["NAME", "NAME 2", "YEAR"]);
});

test("personal template prompt asks for literal placeholder tokens", () => {
  const u = buildPromptUser({
    keyword: "teacher name shirt",
    count: 2,
    styles: [],
    audience: "",
    includeText: true,
    textHint: "",
    notes: "",
    spec: { name: "Teacher", kind: "personal", parts: [], fields: [{ label: "Name", example: "Ms Emma", maxChars: 12, required: true }, { label: "Year", example: "2026", maxChars: 4, required: false }], promptNotes: "" },
  });
  assert.match(u, /FIXED uppercase placeholder token/);
  assert.match(u, /NAME \(Name, buyer types up to 12 characters\); YEAR/);
  assert.match(u, /Never invent real names/);
  assert.match(imagePrompt("A apple", "light", "NAME", ["NAME", "YEAR"]), /"NAME", "YEAR" literally/);
  assert.match(variantEditPrompt("dark", ["NAME"]), /Keep the placeholder tokens "NAME"/);
});

test("auto samples and sample edit prompt", () => {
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
  const e = sampleEditPrompt({ NAME: "Liam", YEAR: "2025" }, "neutral");
  assert.match(e, /"NAME" -> "Liam", "YEAR" -> "2025"/);
  assert.match(e, /#FF00FF/);
});
