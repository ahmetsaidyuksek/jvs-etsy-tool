import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addToGroup,
  composeValue,
  groupValues,
  moveGroup,
  moveWithinGroup,
  relabelValue,
  removeGroup,
  renameGroup,
  splitValue,
} from "./variation-groups";

const rows = (...values: string[]) => values.map((value, i) => ({ key: `k${i}`, value }));
const vals = (r: { value: string }[]) => r.map((x) => x.value);

test("splitValue / composeValue", () => {
  assert.deepEqual(splitValue("Short Sleeve / S"), { group: "Short Sleeve", label: "S" });
  assert.deepEqual(splitValue("XL"), { group: null, label: "XL" });
  assert.deepEqual(splitValue("Youth S. Sleeve / XS"), { group: "Youth S. Sleeve", label: "XS" });
  assert.equal(composeValue("Long Sleeve", " M "), "Long Sleeve / M");
  assert.equal(composeValue(null, "M"), "M");
});

test("groupValues: ilk görünme sırası, grupsuzlar ayrı kova", () => {
  const g = groupValues(rows("SS / S", "LS / S", "SS / M", "XL"));
  assert.deepEqual(g.map((x) => x.group), ["SS", "LS", null]);
  assert.deepEqual(vals(g[0].rows), ["SS / S", "SS / M"]);
});

test("renameGroup anahtarları korur", () => {
  const r = renameGroup(rows("SS / S", "SS / M", "LS / S"), "SS", "Short Sleeve");
  assert.deepEqual(vals(r), ["Short Sleeve / S", "Short Sleeve / M", "LS / S"]);
  assert.deepEqual(r.map((x) => x.key), ["k0", "k1", "k2"]);
});

test("moveGroup ve moveWithinGroup düz listeyi yeniden sıralar", () => {
  const base = rows("SS / S", "SS / M", "LS / S", "LS / M");
  assert.deepEqual(vals(moveGroup(base, 1, 0)), ["LS / S", "LS / M", "SS / S", "SS / M"]);
  assert.deepEqual(vals(moveWithinGroup(base, "LS", 1, 0)), ["SS / S", "SS / M", "LS / M", "LS / S"]);
  assert.deepEqual(vals(moveGroup(base, 0, 5)), vals(base));
});

test("addToGroup: grubun sonuna ekler, tekrarı atlar, yeni grup açar", () => {
  let n = 0;
  const make = (value: string) => ({ key: `n${n++}`, value });
  const base = rows("SS / S", "LS / S");
  const a = addToGroup(base, "SS", ["M", "s", "L"], make);
  assert.deepEqual(vals(a.rows), ["SS / S", "SS / M", "SS / L", "LS / S"]);
  assert.deepEqual(a.skipped, ["s"]);
  const b = addToGroup(base, "Youth", ["XS"], make);
  assert.deepEqual(vals(b.rows), ["SS / S", "LS / S", "Youth / XS"]);
  const c = addToGroup(base, null, ["One Size"], make);
  assert.deepEqual(vals(c.rows), ["SS / S", "LS / S", "One Size"]);
});

test("removeGroup ve relabelValue", () => {
  const base = rows("SS / S", "LS / S", "SS / M");
  const r = removeGroup(base, "ss");
  assert.deepEqual(vals(r.rows), ["LS / S"]);
  assert.deepEqual(r.removedKeys, ["k0", "k2"]);
  assert.deepEqual(vals(relabelValue(base, "k1", "XL")), ["SS / S", "LS / XL", "SS / M"]);
});
