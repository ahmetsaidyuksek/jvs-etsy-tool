import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CANVAS, defaultLayout, fileNameFor, layersFromSuggestion, parseOrderLines, resolveText, sanitizeLayers, tokensIn, tooLong, type TemplateField } from "./template-core";

const fields: TemplateField[] = [
  { placeholder: "NAME", label: "Name", example: "Emma", maxChars: 8, required: true },
  { placeholder: "YEAR", label: "Year", example: "2026", maxChars: 4, required: false },
];

test("resolveText fills tokens, keeps placeholder when empty, uppercase option", () => {
  assert.equal(resolveText("Class of {YEAR}", { YEAR: "2026" }), "Class of 2026");
  assert.equal(resolveText("{NAME}'s Crew", {}), "NAME's Crew");
  assert.equal(resolveText("{NAME}", { NAME: "ilsu" }, true), "ILSU");
  assert.deepEqual(tokensIn("{NAME} & {YEAR} {NAME}"), ["NAME", "YEAR"]);
});

test("default layout: image + one text layer per field", () => {
  const l = defaultLayout(fields);
  assert.equal(l[0].kind, "image");
  assert.equal(l.filter((x) => x.kind === "text").length, 2);
  const t = l[1];
  assert.ok(t.kind === "text" && t.text === "{NAME}");
});

test("sanitizeLayers clamps and drops garbage", () => {
  const l = sanitizeLayers([{ kind: "text", text: "x".repeat(500), fontSize: 99999, fill: { dark: "red" }, curve: 500 }, { kind: "bogus" }, null, { kind: "image", width: -5 }], DEFAULT_CANVAS);
  assert.equal(l.length, 2);
  const t = l[0];
  assert.ok(t.kind === "text");
  if (t.kind === "text") {
    assert.equal(t.text.length, 300);
    assert.equal(t.fontSize, 4500);
    assert.equal(t.curve, 100);
    assert.equal(t.fill.dark, "#1D1D1F");
  }
  assert.ok(l[1].kind === "image" && l[1].width === 10);
});

test("order lines map to fields, enforce max chars, file names are safe", () => {
  const rows = parseOrderLines("Emma, 2026\n\nŞükrü Öztürk;2025\nOnlyName", fields);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { NAME: "Emma", YEAR: "2026" });
  assert.equal(rows[1].NAME, "Şükrü Öz");
  assert.deepEqual(rows[2], { NAME: "OnlyName" });
  assert.equal(fileNameFor({ NAME: "Şükrü Öz", YEAR: "2025" }), "Sukru-Oz-2025");
  assert.equal(fileNameFor({}), "tasarim");
  assert.deepEqual(tooLong({ NAME: "Christopher" }, fields), ["NAME"]);
});

test("AI layout suggestion -> text layers (unknown fonts/tokens tolerated)", () => {
  const raw = '```json\n[{"text":"{NAME}","fontFamily":"Pacifico","size":0.1,"x":0.5,"y":0.8,"colors":{"dark":"#112233","light":"#FFEEDD","neutral":"#444444"},"curve":20,"outline":true},{"text":"Est. {YEAR} {FOO}","fontFamily":"Comic Sans","y":0.9},{"text":""}]\n```';
  const l = layersFromSuggestion(raw, fields);
  assert.equal(l.length, 2);
  assert.equal(l[0].fontFamily, "Pacifico");
  assert.equal(l[0].fontSize, 450);
  assert.equal(l[0].top, 4320);
  assert.equal(l[0].fill.dark, "#112233");
  assert.ok(l[0].stroke);
  assert.equal(l[1].fontFamily, "Bebas Neue");
  assert.equal(l[1].text, "Est. {YEAR} FOO");
  assert.deepEqual(layersFromSuggestion("nope", fields), []);
});
