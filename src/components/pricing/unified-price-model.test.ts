// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/components/pricing/unified-price-model.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { cellKeysFor, editableFlagsFor, groupRowsOf, nextEnabled, readOnlyHint, toggleStates } from "./unified-price-model";

const groups = groupRowsOf([
  { key: "a", value: "Short Sleeve / S" },
  { key: "b", value: "Short Sleeve / M" },
  { key: "c", value: "One Size" },
  { key: "d", value: "Sweatshirt / S" },
  { key: "e", value: "Short Sleeve / L" },
]);
const columns = [
  { key: "w", label: "White" },
  { key: "k", label: "Black" },
];

test("groupRowsOf: gruplar ilk gorunmede birlesir, grupsuz satir tek kalir, kisa etiket", () => {
  assert.deepEqual(
    groups.map((g) => [g.key, g.label, g.rows.map((r) => r.key)]),
    [
      ["Short Sleeve", "Short Sleeve", ["a", "b", "e"]],
      ["__single:c", null, ["c"]],
      ["Sweatshirt", "Sweatshirt", ["d"]],
    ],
  );
  assert.equal(groups[0].rows[0].label, "S");
  assert.equal(groups[0].rows[0].title, "Short Sleeve / S");
  assert.equal(groups[1].rows[0].label, "One Size");
});

test("editableFlagsFor: kipe gore duzenlenebilir girdiler", () => {
  assert.deepEqual(editableFlagsFor("none"), { all: true, group: false, row: false, col: false, cell: false });
  assert.deepEqual(editableFlagsFor("size"), { all: true, group: true, row: true, col: false, cell: false });
  assert.deepEqual(editableFlagsFor("color"), { all: true, group: false, row: false, col: true, cell: false });
  assert.deepEqual(editableFlagsFor("both"), { all: true, group: true, row: true, col: true, cell: true });
  assert.ok(readOnlyHint("size").includes("satır"));
  assert.ok(readOnlyHint("color").includes("sütun"));
  assert.ok(readOnlyHint("none").includes("Tümü"));
  assert.equal(readOnlyHint("both"), "");
});

test("cellKeysFor: hedefe gore hucre anahtarlari", () => {
  assert.equal(cellKeysFor(groups, columns, { kind: "all" }).length, 10);
  assert.deepEqual(cellKeysFor(groups, columns, { kind: "row", a: "c" }), ["c|w", "c|k"]);
  assert.deepEqual(cellKeysFor(groups, columns, { kind: "col", a: "k" }), ["a|k", "b|k", "e|k", "c|k", "d|k"]);
  assert.deepEqual(cellKeysFor(groups, columns, { kind: "group", a: "Sweatshirt" }), ["d|w", "d|k"]);
  assert.deepEqual(cellKeysFor(groups, columns, { kind: "groupCol", a: "Short Sleeve", b: "w" }), ["a|w", "b|w", "e|w"]);
  assert.deepEqual(cellKeysFor(groups, columns, { kind: "cell", a: "b", b: "k" }), ["b|k"]);
});

test("toggleStates: uc durumlu sayim ve etkin sayisi", () => {
  const cells = { "a|w": { off: true }, "b|w": { off: true }, "e|w": { off: true }, "c|k": { off: true } };
  const st = toggleStates(groups, columns, cells);
  assert.equal(st.total, 10);
  assert.equal(st.enabled, 6);
  assert.equal(st.all, "mixed");
  assert.equal(st.group["Short Sleeve"], "mixed");
  assert.equal(st.groupCol["Short Sleeve|w"], "off");
  assert.equal(st.groupCol["Short Sleeve|k"], "on");
  assert.equal(st.col.w, "mixed");
  assert.equal(st.row.a, "mixed");
  assert.equal(st.row.d, "on");
  assert.equal(nextEnabled("on"), false);
  assert.equal(nextEnabled("mixed"), true);
  assert.equal(nextEnabled("off"), true);
  assert.equal(toggleStates(groups, columns, {}).all, "on");
});
