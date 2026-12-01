import assert from "node:assert/strict";
import { test } from "node:test";
import { colorsWithoutMockup, resolveLinkedMockups, type LinkedMockupInput } from "./links";
import { colorKey, colorNameError, effectiveColorValue, EMPTY_FILTERS, filterMockups, type LibraryMockupDTO } from "./types";

const m = (id: string, color: string, o: Partial<LinkedMockupInput["mockup"]> = {}, link: Partial<LinkedMockupInput> = {}): LinkedMockupInput => ({
  linkColorValue: null,
  linkRank: 1,
  ...link,
  mockup: { id, colorName: color, status: "uploaded", driveFileId: `d-${id}`, viewLabel: "Ön", width: 10, height: 20, printAreas: "[]", createdAt: 1, ...o },
});

test("resolveLinkedMockups: etkin renk, sira, yalnizca yuklenenler, tekrarsiz", () => {
  const r = resolveLinkedMockups([
    m("c", "White", {}, { linkRank: 2 }),
    m("a", "Black", { createdAt: 5 }, { linkRank: 1 }),
    m("b", "Black", { createdAt: 3 }, { linkRank: 1, linkColorValue: "Siyah" }),
    m("p", "Black", { status: "pending", driveFileId: null }),
    m("f", "Black", { status: "failed" }),
    m("a", "Black", { createdAt: 5 }, { linkRank: 9 }),
  ]);
  assert.deepEqual(r.map((x) => [x.id, x.colorValue]), [["b", "Siyah"], ["a", "Black"], ["c", "White"]]);
});

test("colorsWithoutMockup", () => {
  const r = resolveLinkedMockups([m("a", "Black"), m("b", "White", {}, { linkColorValue: "Beyaz" })]);
  assert.deepEqual(colorsWithoutMockup(["Black", "White", "Beyaz"], r), ["White"]);
});

test("effectiveColorValue / colorKey / colorNameError", () => {
  assert.equal(effectiveColorValue(null, "Black"), "Black");
  assert.equal(effectiveColorValue("  ", "Black"), "Black");
  assert.equal(effectiveColorValue("Siyah", "Black"), "Siyah");
  assert.equal(colorKey("  Heather   DUST "), "heather dust");
  assert.equal(colorNameError("Black"), null);
  assert.notEqual(colorNameError(""), null);
  assert.notEqual(colorNameError("a:b"), null);
  assert.notEqual(colorNameError("x".repeat(41)), null);
  assert.notEqual(colorNameError(".gizli"), null);
});

test("filterMockups", () => {
  const base = { shade: "dark", fileName: "", originalName: null, mimeType: "", sizeBytes: 1, width: null, height: null, status: "uploaded", viewNote: "", ageGroup: "", angle: "" } as const;
  const extra = { printAreas: [], linkedProfiles: [], modelIds: [] as string[], categories: [] as string[], themes: [] as string[] };
  const a: LibraryMockupDTO = { ...base, ...extra, id: "a", colorId: "c1", colorName: "Black", garmentType: "Hoodie", genders: ["Kadın"], placements: ["Ön", "Arka"], views: ["Model"] };
  const b: LibraryMockupDTO = { ...base, ...extra, id: "b", colorId: "c2", colorName: "White", garmentType: "", genders: [], placements: ["Ön"], views: ["Ön"] };
  assert.equal(filterMockups([a, b], EMPTY_FILTERS).length, 2);
  assert.deepEqual(filterMockups([a, b], { ...EMPTY_FILTERS, color: "c2" }).map((x) => x.id), ["b"]);
  assert.deepEqual(filterMockups([a, b], { ...EMPTY_FILTERS, garmentType: "Hoodie", gender: "Kadın" }).map((x) => x.id), ["a"]);
  assert.deepEqual(filterMockups([a, b], { ...EMPTY_FILTERS, placement: "Ön" }).map((x) => x.id), ["a", "b"]);
  assert.deepEqual(filterMockups([a, b], { ...EMPTY_FILTERS, placement: "Arka", view: "Model" }).map((x) => x.id), ["a"]);
});
