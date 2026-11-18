// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/components/profiles/profile-price-table-model.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { cellId, initialPriceMode, setCellsOff, type CellMap, type PricingState } from "./pricing-state";
import { cellKeysFor } from "@/components/pricing/unified-price-model";
import { fillCellField, fillValueOk, patchCellField, patchGroupField, profileTableModel, VIRTUAL_COL } from "./profile-price-table-model";

const sizes = [
  { key: "s1", value: "Short Sleeve / S", price: "", cost: "" },
  { key: "s2", value: "Short Sleeve / M", price: "25", cost: "" },
  { key: "s3", value: "One Size", price: "", cost: "" },
];
const colors = [
  { key: "c1", value: "White", price: "", cost: "" },
  { key: "c2", value: "Black", price: "30", cost: "12" },
];

function state(over: Partial<PricingState> = {}): PricingState {
  return {
    mode: "both",
    basePrice: "20",
    baseCost: "8",
    buyerShipping: "",
    sizes,
    colors,
    groups: { "Short Sleeve": { price: "22", cost: "9" } },
    cells: {},
    ...over,
  };
}

test("yeni profil varsayilan kipi both", () => {
  assert.equal(initialPriceMode(null), "both");
});

test("both: her hucre duzenlenebilir, deger bos, yer tutucu = hucresiz etkin deger", () => {
  const cells: CellMap = { [cellId("s1", "c1")]: { price: "40", cost: "" } };
  const m = profileTableModel(state({ cells }));
  assert.deepEqual(m.editable, { all: true, group: true, row: true, col: true, cell: true });
  assert.equal(m.canToggle, true);
  const c11 = m.cells["s1|c1"];
  assert.equal(c11.price, "40");
  assert.equal(c11.pricePh, "22.00"); // grup
  assert.equal(c11.priceCents, 4000);
  assert.equal(m.cells["s1|c2"].price, "");
  assert.equal(m.cells["s1|c2"].pricePh, "22.00"); // grup renkten once gelir
  assert.equal(m.cells["s3|c2"].pricePh, "30.00"); // renk
  assert.equal(m.cells["s3|c1"].pricePh, "20.00"); // baz
  assert.equal(m.cells["s2|c1"].pricePh, "25.00"); // beden
});

test("size: hucreler salt okunur ve satirin etkin fiyatini gosterir; sutun girdisi yok", () => {
  const m = profileTableModel(state({ mode: "size" }));
  assert.deepEqual(m.editable, { all: true, group: true, row: true, col: false, cell: false });
  assert.equal(m.cells["s1|c2"].price, "22.00");
  assert.equal(m.cells["s2|c1"].price, "25.00");
  assert.equal(m.cells["s3|c2"].price, "20.00");
  assert.equal(m.cells["s1|c1"].cost, "9.00");
});

test("color / none: salt okunur hucreler", () => {
  const color = profileTableModel(state({ mode: "color" }));
  assert.deepEqual(color.editable, { all: true, group: false, row: false, col: true, cell: false });
  assert.equal(color.cells["s1|c2"].price, "30.00");
  assert.equal(color.cells["s1|c1"].price, "20.00");
  const none = profileTableModel(state({ mode: "none" }));
  assert.deepEqual(none.editable, { all: true, group: false, row: false, col: false, cell: false });
  assert.equal(none.cells["s2|c2"].price, "20.00");
});

test("baslik alanlari (size modu): deger kendi kademesi, yer tutucu bir ust kademe", () => {
  const m = profileTableModel(state({ mode: "size" }));
  assert.equal(m.allField.price, "20");
  assert.equal(m.groupFields["Short Sleeve"].price, "22");
  assert.equal(m.groupFields["Short Sleeve"].pricePh, "20.00");
  assert.equal(m.rowFields.s2.price, "25");
  assert.equal(m.rowFields.s1.pricePh, "22.00"); // grup
  assert.equal(m.rowFields.s3.pricePh, "20.00"); // grupsuz: baz
  assert.equal(m.colFields.c2.price, "30");
  assert.equal(m.colFields.c2.cost, "12");
  assert.equal(m.colFields.c1.pricePh, "20.00");
});

test("devre disi hucre off olarak isaretlenir, fiyati saklanir", () => {
  const cells = setCellsOff({ [cellId("s1", "c1")]: { price: "40", cost: "" } }, ["s1|c1"], true);
  const m = profileTableModel(state({ cells }));
  assert.equal(m.cells["s1|c1"].off, true);
  assert.equal(m.cells["s1|c1"].price, "40");
  assert.equal(m.cells["s2|c2"].off, false);
});

test("tek eksenli profil: sanal sutun, ac/kapat ve hucre duzenleme yok, satir basligi duzenlenir", () => {
  const m = profileTableModel(state({ mode: "both", colors: [] }));
  assert.equal(m.canToggle, false);
  assert.equal(m.editable.cell, false);
  assert.equal(m.editable.col, false);
  assert.equal(m.editable.row, true);
  assert.equal(m.columns[0].key, VIRTUAL_COL);
  assert.equal(m.cells[`s2|${VIRTUAL_COL}`].price, "25.00");
});

test("patchGroupField / patchCellField: yazar, bos kalinca kaydi siler, yeni nesne dondurur", () => {
  const g0 = { "Short Sleeve": { price: "22", cost: "" } };
  const g1 = patchGroupField(g0, "Short Sleeve", "cost", "9");
  assert.deepEqual(g1["Short Sleeve"], { price: "22", cost: "9" });
  assert.notEqual(g1, g0);
  const g2 = patchGroupField(patchGroupField(g1, "Short Sleeve", "price", ""), "Short Sleeve", "cost", " ");
  assert.deepEqual(g2, {});

  const c1 = patchCellField({}, "s1|c1", "price", "31");
  assert.deepEqual(c1["s1|c1"], { price: "31", cost: "" });
  const off = patchCellField({ "s1|c1": { price: "5", cost: "", off: true } }, "s1|c1", "price", "");
  assert.deepEqual(off["s1|c1"], { price: "", cost: "", off: true }); // devre disi bilgisi korunur
  assert.deepEqual(patchCellField(c1, "s1|c1", "price", ""), {});
});

test("both: baslikler ortak etkin degeri gosterir, farkliysa bos + karisik", () => {
  const m = profileTableModel(state());
  assert.equal(m.headersFill, true);
  assert.equal(m.allField.price, "");
  assert.equal(m.allField.pricePh, "karışık");
  // s2 (25) tum renklerde ayni; s1 grup 22 ama renk... beden/grup renkten once gelir -> s1 satiri 22
  assert.equal(m.rowFields.s2.price, "25.00");
  assert.equal(m.rowFields.s1.price, "22.00");
  assert.equal(m.rowFields.s3.price, ""); // White baz 20, Black renk 30
  assert.equal(m.colFields.c2.price, ""); // 22, 25, 30
  assert.equal(m.groupFields["Short Sleeve"].price, ""); // 22 ve 25
  const filled = profileTableModel(state({ cells: Object.fromEntries(["s1", "s2", "s3"].flatMap((s) => ["c1", "c2"].map((c) => [`${s}|${c}`, { price: "33", cost: "" }]))) }));
  assert.equal(filled.allField.price, "33.00");
  assert.equal(filled.colFields.c1.price, "33.00");
});

test("both: baslik doldurma kapsamdaki tum hucrelere (off dahil) yazar, kademelere dokunmaz", () => {
  const st = state({ cells: { "s1|c1": { price: "", cost: "", off: true } } });
  const m = profileTableModel(st);
  const group = fillCellField(st.cells, cellKeysFor(m.groups, m.columns, { kind: "group", a: "Short Sleeve" }), "price", "27");
  assert.deepEqual(Object.keys(group).sort(), ["s1|c1", "s1|c2", "s2|c1", "s2|c2"]);
  assert.equal(group["s1|c1"].price, "27");
  assert.equal(group["s1|c1"].off, true); // off korunur, fiyat yazilir
  const row = fillCellField({}, cellKeysFor(m.groups, m.columns, { kind: "row", a: "s3" }), "cost", "7");
  assert.deepEqual(Object.keys(row).sort(), ["s3|c1", "s3|c2"]);
  const col = fillCellField({}, cellKeysFor(m.groups, m.columns, { kind: "col", a: "c2" }), "price", "31");
  assert.equal(Object.keys(col).length, 3);
  const all = fillCellField({}, cellKeysFor(m.groups, m.columns, { kind: "all" }), "price", "31");
  assert.equal(Object.keys(all).length, 6);
  // kademeler (state) degismez; doldurma sonrasi hucreler ortak deger gosterir
  const after = profileTableModel({ ...st, cells: all });
  assert.equal(after.allField.price, "31.00");
  assert.equal(st.sizes[1].price, "25");
  assert.equal(st.groups["Short Sleeve"].price, "22");
  assert.equal(st.colors[1].price, "30");
});

test("fillValueOk: bos/gecersiz yok sayilir", () => {
  assert.equal(fillValueOk("price", ""), false);
  assert.equal(fillValueOk("price", "abc"), false);
  assert.equal(fillValueOk("price", "0.1"), false);
  assert.equal(fillValueOk("price", "12,5"), true);
  assert.equal(fillValueOk("cost", "0"), true);
});
