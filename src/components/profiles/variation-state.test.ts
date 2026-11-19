import { test } from "node:test";
import assert from "node:assert/strict";
import { listCells } from "@/lib/variations/combos";
import { legacyToModel } from "@/lib/variations/legacy";
import { inputToModel } from "@/lib/variations/schema";
import { productionLegacy } from "@/test-support/production-profile";
import {
  MAX_VALUES,
  addValuesTo,
  addVariation,
  comboId,
  comboIds,
  comboStats,
  commonField,
  emptyVariation,
  formFromModel,
  formToInput,
  formToModel,
  hiddenOverrideCount,
  modeAfterDrop,
  modeAfterMove,
  moveVariation,
  removeVariation,
  renameGroupIn,
  setCombosField,
  setCombosOff,
  setGroupField,
  setIsColor,
  triOf,
  updateVariation,
  valueEffective,
  type VarForm,
  type VState,
} from "./variation-state";

const base = { priceCents: 2000, costCents: 1000 };

function threeVars(): VarForm {
  let form: VarForm = { vars: [emptyVariation("Size"), emptyVariation("Color", true), emptyVariation("Style")], mode: "all", combos: {} };
  form = updateVariation(form, 0, (v) => addValuesTo(v, null, ["S", "M"]).v);
  form = updateVariation(form, 1, (v) => addValuesTo(v, null, ["Black", "White"], "dark").v);
  form = updateVariation(form, 2, (v) => addValuesTo(v, null, ["Front", "Back"]).v);
  return form;
}

test("üretim profili: model -> form -> girdi -> model aynı etkin hücreleri verir", () => {
  for (const mode of ["both", "size", "color", "none", null]) {
    const model = legacyToModel(productionLegacy(mode));
    const form = formFromModel(model, model.priceMode ?? "all");
    const input = formToInput(form);
    const back = inputToModel(input);
    const mm = model.priceMode === null ? { ...model, priceMode: "all" as const } : model;
    const bb = { ...back, priceMode: mm.priceMode };
    assert.equal(back.priceMode, mm.priceMode);
    const a = listCells(mm, base);
    const b = listCells(bb, base);
    assert.equal(a.length, 400);
    assert.deepEqual(b.map((c) => [c.keys, c.priceCents, c.costCents, c.enabled]), a.map((c) => [c.keys, c.priceCents, c.costCents, c.enabled]));
    // toleranslı model de aynı
    const tm = formToModel(form);
    assert.deepEqual(listCells(tm, base).map((c) => [c.priceCents, c.costCents, c.enabled]), a.map((c) => [c.priceCents, c.costCents, c.enabled]));
  }
});

test("form -> girdi: grup fiyatı yalnız var olan gruplara, renk tonu yalnız renk varyasyonuna", () => {
  const model = legacyToModel(productionLegacy("both"));
  const input = formToInput(formFromModel(model, "all"));
  assert.equal(input.variations[0].groups?.length, 3);
  assert.equal(input.variations[0].values[0].shade, undefined);
  assert.equal(input.variations[1].values[1].shade, "dark");
  assert.equal(input.variations[1].isColor, true);
});

test("varyasyon yeniden sıralama: kombinasyon anahtarları ve fiyat kipi taşınır", () => {
  let form = threeVars();
  const ids = comboIds(form.vars, { row: form.vars[0].rows[0].key, col: form.vars[1].rows[1].key, tab: form.vars[2].rows[1].key });
  assert.equal(ids.length, 1);
  form = { ...form, mode: "variation:2", combos: setCombosField(setCombosOff(form.combos, ids, true), ids, "price", "9.99") };
  const before = formToInput(form).combos![0];
  assert.deepEqual(before.keys, ["S", "White", "Back"]);
  const moved = moveVariation(form, 2, 0); // Style en başa
  assert.equal(moved.mode, "variation:0");
  assert.deepEqual(moved.vars.map((v) => v.name), ["Style", "Size", "Color"]);
  const after = formToInput(moved).combos![0];
  assert.deepEqual(after.keys, ["Back", "S", "White"]);
  assert.equal(after.price, 9.99);
  assert.equal(after.enabled, false);
  // geri al
  assert.deepEqual(formToInput(moveVariation(moved, 0, 2)).combos![0].keys, before.keys);
});

test("modeAfterMove / modeAfterDrop dizinleri", () => {
  assert.equal(modeAfterMove("variation:0", 0, 2), "variation:2");
  assert.equal(modeAfterMove("variation:1", 0, 2), "variation:0");
  assert.equal(modeAfterMove("variation:2", 2, 0), "variation:0");
  assert.equal(modeAfterMove("variation:0", 2, 0), "variation:1");
  assert.equal(modeAfterMove("all", 0, 1), "all");
  assert.equal(modeAfterDrop("variation:1", 1), "none");
  assert.equal(modeAfterDrop("variation:2", 0), "variation:1");
  assert.equal(modeAfterDrop("variation:0", 1), "variation:0");
});

test("varyasyon silme: kip uyarlanır, kombinasyon ayarları temizlenir; ekleme 3'te durur", () => {
  let form = threeVars();
  form = { ...form, mode: "variation:2", combos: setCombosOff(form.combos, comboIds(form.vars, { tab: form.vars[2].rows[0].key }), true) };
  const dropped = removeVariation(form, 0);
  assert.equal(dropped.mode, "variation:1");
  assert.deepEqual(dropped.combos, {});
  assert.equal(removeVariation(form, 2).mode, "none");
  assert.equal(addVariation(form).vars.length, 3);
  assert.equal(addVariation({ ...form, vars: form.vars.slice(0, 2) }).vars.length, 3);
});

test("en fazla bir renk varyasyonu", () => {
  const form = threeVars();
  assert.equal(setIsColor(form, 0, true).vars[0].isColor, false);
  const off = setIsColor(form, 1, false);
  assert.equal(setIsColor(off, 0, true).vars[0].isColor, true);
});

test("addValuesTo: doğrulama, tekrar ve sınır", () => {
  const v = emptyVariation("Size");
  assert.match(addValuesTo(v, null, ["Bad (x)"]).error ?? "", /parantez/);
  assert.match(addValuesTo(v, "Short Sleeve", ["Extra Long Size"]).error ?? "", /en fazla 20/);
  const ok = addValuesTo(v, "SS", ["S", "M"]);
  assert.deepEqual(ok.v.rows.map((r) => r.value), ["SS / S", "SS / M"]);
  const dup = addValuesTo(ok.v, "SS", ["m", "L"]);
  assert.deepEqual(dup.v.rows.map((r) => r.value), ["SS / S", "SS / M", "SS / L"]);
  assert.deepEqual(dup.skipped, ["m"]);
  const many = Array.from({ length: MAX_VALUES + 1 }, (_, i) => `V${i}`);
  assert.match(addValuesTo(v, null, many).error ?? "", /en fazla 70/);
});

test("grup adı değişince grup fiyatları taşınır; çakışma ve / reddedilir", () => {
  let v: VState = addValuesTo(addValuesTo(emptyVariation("Size"), "SS", ["S", "M"]).v, "LS", ["S"]).v;
  v = setGroupField(v, "SS", "price", "25");
  const r = renameGroupIn(v, "SS", "Short");
  assert.equal(r.error, null);
  assert.deepEqual(r.v.rows.map((x) => x.value), ["Short / S", "Short / M", "LS / S"]);
  assert.equal(r.v.groups.Short.price, "25");
  assert.equal(r.v.groups.SS, undefined);
  assert.match(renameGroupIn(v, "SS", "ls").error ?? "", /başka bir grup/);
  assert.match(renameGroupIn(v, "SS", "A/B").error ?? "", /kullanılamaz/);
  assert.match(renameGroupIn(v, "SS", "A very long group name").error ?? "", /en fazla 20/);
});

test("silinen değer/grup ayarları temizlenir (updateVariation)", () => {
  let form = threeVars();
  const ids = comboIds(form.vars, { row: form.vars[0].rows[0].key });
  form = { ...form, combos: setCombosOff(form.combos, ids, true) };
  assert.equal(Object.keys(form.combos).length, 4);
  form = updateVariation(form, 0, (v) => ({ ...v, rows: v.rows.slice(1) }));
  assert.deepEqual(form.combos, {});
});

test("sekme kapsamı: sekme yalnız o 3. değerin kombinasyonlarını, Tümü hepsini etkiler", () => {
  let form = threeVars();
  const [front, back] = form.vars[2].rows;
  const tabIds = comboIds(form.vars, { tab: front.key });
  const allIds = comboIds(form.vars, {});
  assert.equal(tabIds.length, 4);
  assert.equal(allIds.length, 8);
  form = { ...form, combos: setCombosField(form.combos, tabIds, "price", "30") };
  assert.equal(commonField(form.combos, tabIds, "price").value, "30");
  assert.equal(commonField(form.combos, allIds, "price").mixed, true);
  assert.equal(commonField(form.combos, comboIds(form.vars, { tab: back.key }), "price").value, "");
  // Tümü sekmesinde satır kapatma: tüm 3. değerlere uygulanır
  const row0 = form.vars[0].rows[0].key;
  const rowAll = comboIds(form.vars, { row: row0, tab: null });
  assert.equal(rowAll.length, 4);
  form = { ...form, combos: setCombosOff(form.combos, rowAll, true) };
  assert.equal(triOf(form.combos, rowAll), "off");
  assert.equal(triOf(form.combos, allIds), "mixed");
  assert.equal(triOf(form.combos, comboIds(form.vars, { row: row0, tab: front.key })), "off");
  // aç: fiyatlı kayıt kalır, fiyatsız silinir
  form = { ...form, combos: setCombosOff(form.combos, rowAll, false) };
  assert.equal(triOf(form.combos, rowAll), "on");
  assert.equal(Object.keys(form.combos).length, 4); // yalnız 30 fiyatlı olanlar
  // sütun + grup seçicileri
  assert.equal(comboIds(form.vars, { col: form.vars[1].rows[0].key, tab: front.key }).length, 2);
  assert.equal(comboIds(form.vars, { group: "x" }).length, 0);
});

test("ürün sınırı: 3 varyasyonda 2500, fiyat 'all' ise 400; 2 varyasyonda 400", () => {
  let form = threeVars();
  const fill = (n: number) => (v: VState) => addValuesTo(emptyVariation(v.name), null, Array.from({ length: n }, (_, i) => `V${i}`)).v;
  form = updateVariation(form, 0, fill(20));
  form = updateVariation(form, 1, fill(20));
  form = updateVariation(form, 2, fill(3)); // 1200
  const all = comboStats({ ...form, mode: "all" });
  assert.equal(all.total, 1200);
  assert.equal(all.cap, 400);
  assert.match(all.limitError ?? "", /en fazla 400/);
  const one = comboStats({ ...form, mode: "variation:0" });
  assert.equal(one.cap, 2500);
  assert.equal(one.limitError, null);
  const two = comboStats({ ...form, vars: form.vars.slice(0, 2), mode: "variation:0", combos: {} });
  assert.equal(two.cap, 400);
  assert.equal(two.total, 400);
  assert.equal(two.limitError, null);
});

test("etkin sayısı ve hiç etkin kombinasyon yok", () => {
  let form = threeVars();
  assert.deepEqual([comboStats(form).enabled, comboStats(form).total], [8, 8]);
  form = { ...form, combos: setCombosOff(form.combos, comboIds(form.vars), true) };
  const s = comboStats(form);
  assert.equal(s.enabled, 0);
  assert.equal(s.noneEnabled, true);
});

test("kullanılmayan fiyat ayarı sayacı", () => {
  let form = threeVars();
  form = updateVariation(form, 0, (v) => ({ ...v, rows: v.rows.map((r, i) => (i === 0 ? { ...r, price: "10" } : r)) }));
  form = updateVariation(form, 1, (v) => ({ ...v, rows: v.rows.map((r, i) => (i === 0 ? { ...r, price: "11" } : r)) }));
  const ids = comboIds(form.vars, { row: form.vars[0].rows[0].key, col: form.vars[1].rows[0].key, tab: form.vars[2].rows[0].key });
  form = { ...form, combos: setCombosField(form.combos, ids, "price", "12") };
  assert.equal(hiddenOverrideCount({ ...form, mode: "all" }), 0);
  assert.equal(hiddenOverrideCount({ ...form, mode: "none" }), 3);
  assert.equal(hiddenOverrideCount({ ...form, mode: "variation:0" }), 2); // renk değeri + kombinasyon
  // kapatma kaydı (fiyatsız) sayılmaz
  const off = { ...form, mode: "none" as const, combos: setCombosOff({}, ids, true) };
  assert.equal(hiddenOverrideCount(off), 2);
});

test("valueEffective: kendi > grup > baz", () => {
  let v: VState = addValuesTo(emptyVariation("Size"), "SS", ["S", "M"]).v;
  v = setGroupField(v, "SS", "price", "25");
  v = { ...v, rows: v.rows.map((r, i) => (i === 1 ? { ...r, price: "30", cost: "5" } : r)) };
  const s = valueEffective(v, v.rows[0], base);
  assert.equal(s.priceCents, 2500);
  assert.equal(s.costCents, 1000);
  assert.equal(s.pricePh, "25.00");
  const m = valueEffective(v, v.rows[1], base);
  assert.equal(m.priceCents, 3000);
  assert.equal(m.costCents, 500);
});

test("comboId sıradan bağımsız", () => {
  assert.equal(comboId(["a", "b", "c"]), comboId(["c", "a", "b"]));
});
