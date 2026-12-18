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
  assert.equal(validateOptionList(Array.from({ length: 61 }, (_, i) => `v${i}`)).ok, false);
});

test("parseOptionList: bozuk/bos veride tur varsayilani", () => {
  assert.deepEqual(parseOptionList(null, "genders"), [...DEFAULT_MOCKUP_OPTIONS.genders]);
  assert.deepEqual(parseOptionList("{bozuk", "placements"), [...DEFAULT_MOCKUP_OPTIONS.placements]);
  assert.deepEqual(parseOptionList(null, "garmentTypes"), ["Short Sleeve", "Long Sleeve", "Sweatshirt", "Hoodie", "Tank Top", "Youth Short Sleeve"]);
  assert.deepEqual(parseOptionList("[]", "views").slice(0, 2), ["Front", "Back"]);
  assert.deepEqual(parseOptionList('["A","B"]', "views"), ["A", "B"]);
});

test("eski varsayilan liste yeni varsayilana yukseltilir, ozellestirilmis liste korunur", () => {
  assert.deepEqual(parseOptionList('["Kadın","Erkek","Unisex","Çocuk"]', "genders"), ["Woman", "Man", "Unisex", "Boys", "Girls"]);
  assert.deepEqual(parseOptionList('["Ön","Arka","Sağ Kol","Sol Kol","Yaka"]', "placements"), [...DEFAULT_MOCKUP_OPTIONS.placements]);
  assert.deepEqual(parseOptionList('["Kadın","Erkek","Unisex","Çocuk","Bebek"]', "genders"), ["Kadın", "Erkek", "Unisex", "Çocuk", "Bebek"]);
  assert.deepEqual(parseOptionList('["Ön","Arka"]', "placements"), ["Ön", "Arka"]);
});

test("parseStoredList / orderBySettings / optionsWith", () => {
  assert.deepEqual(parseStoredList('[" Ön ","ön","Arka"]'), ["Ön", "Arka"]);
  assert.deepEqual(parseStoredList("x"), []);
  assert.deepEqual(orderBySettings(["Arka", "Eski", "Ön"], ["Ön", "Arka"]), ["Ön", "Arka", "Eski"]);
  assert.deepEqual(optionsWith(["Ön"], ["Eski", "Ön"]), ["Eski", "Ön"]);
});

test("suggestPlacements: kutu rollerinden tasarim yeri", () => {
  const list = [...DEFAULT_MOCKUP_OPTIONS.placements];
  assert.deepEqual(suggestPlacements(["back", "front"], list), ["Front", "Back"]);
  assert.deepEqual(suggestPlacements(["sleeve_left_inner", "sleeve", "collar"], list), ["Right Sleeve Outer", "Left Sleeve Inner", "Collar"]);
  assert.deepEqual(suggestPlacements(["pocket", "shoulder_left", "shoulder_right", "sleeve_left_outer", "sleeve_right_inner"], list), ["Pocket", "Right shoulder", "Left Shoulder", "Right Sleeve Inner", "Left Sleeve Outer"]);
  assert.deepEqual(suggestPlacements(["sleeve", "sleeve_left_inner"], ["Ön", "Sağ Kol", "Sol Kol"]), ["Sağ Kol", "Sol Kol"]);
  assert.deepEqual(suggestPlacements(["collar"], ["Ön"]), []);
});
