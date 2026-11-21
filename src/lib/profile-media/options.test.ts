import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_MOCKUP_OPTIONS, optionsWith, orderBySettings, parseOptionList, parseStoredList, suggestPlacements, validateOptionList } from "./options";

test("validateOptionList", () => {
  assert.deepEqual(validateOptionList([" Ön ", "Arka"]), { ok: true, list: ["Ön", "Arka"] });
  assert.equal(validateOptionList([]).ok, false);
  assert.equal(validateOptionList(["a/b"]).ok, false);
  assert.equal(validateOptionList([""]).ok, false);
  assert.equal(validateOptionList(["x".repeat(41)]).ok, false);
  assert.equal(validateOptionList(["Ön", "ön"]).ok, false);
  assert.equal(validateOptionList(Array.from({ length: 31 }, (_, i) => `v${i}`)).ok, false);
});

test("parseOptionList: bozuk/bos veride tur varsayilani", () => {
  assert.deepEqual(parseOptionList(null, "genders"), [...DEFAULT_MOCKUP_OPTIONS.genders]);
  assert.deepEqual(parseOptionList("{bozuk", "placements"), ["Ön", "Arka", "Sağ Kol", "Sol Kol", "Yaka"]);
  assert.deepEqual(parseOptionList("[]", "views").slice(0, 2), ["Ön", "Arka"]);
  assert.deepEqual(parseOptionList('["A","B"]', "views"), ["A", "B"]);
});

test("parseStoredList / orderBySettings / optionsWith", () => {
  assert.deepEqual(parseStoredList('[" Ön ","ön","Arka"]'), ["Ön", "Arka"]);
  assert.deepEqual(parseStoredList("x"), []);
  assert.deepEqual(orderBySettings(["Arka", "Eski", "Ön"], ["Ön", "Arka"]), ["Ön", "Arka", "Eski"]);
  assert.deepEqual(optionsWith(["Ön"], ["Eski", "Ön"]), ["Eski", "Ön"]);
});

test("suggestPlacements: kutu rollerinden tasarim yeri", () => {
  const list = [...DEFAULT_MOCKUP_OPTIONS.placements];
  assert.deepEqual(suggestPlacements(["back", "front"], list), ["Ön", "Arka"]);
  assert.deepEqual(suggestPlacements(["sleeve_left_inner", "sleeve", "collar"], list), ["Sağ Kol", "Sol Kol", "Yaka"]);
  assert.deepEqual(suggestPlacements(["collar"], ["Ön"]), []);
});
