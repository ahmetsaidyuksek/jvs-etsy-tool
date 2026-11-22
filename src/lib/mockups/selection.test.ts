import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_MOCKUP_FILTERS,
  clearVisible,
  collectFilterOptions,
  defaultSelectionPrimaryAware,
  hasActiveFilters,
  insertKey,
  mockupMatchesFilters,
  orderPrimaryFirst,
  selectVisible,
  visibleKeys,
} from "./selection";

const m = (garmentType: string, genders: string[], views: string[], placements: string[], isPrimary = false, rank = 1) => ({ garmentType, genders, views, placements, isPrimary, rank });

test("orderPrimaryFirst: ana gorseller basa (rank sirasiyla), kalan sira korunur", () => {
  const info = (k: string) => ({ a: { primary: false, rank: 1 }, b: { primary: true, rank: 5 }, c: { primary: false, rank: 2 }, d: { primary: true, rank: 3 } })[k];
  assert.deepEqual(orderPrimaryFirst(["a", "b", "c", "d"], info), ["d", "b", "a", "c"]);
  assert.deepEqual(orderPrimaryFirst(["a", "c"], info), ["a", "c"]);
  assert.deepEqual(orderPrimaryFirst(["x"], () => undefined), ["x"]);
});

test("insertKey: ana gorsel ana blogunun sonuna/rank yerine, normal gorsel sona; var olan eklenmez", () => {
  const rank: Record<string, { primary: boolean; rank: number }> = {
    p1: { primary: true, rank: 1 },
    p3: { primary: true, rank: 3 },
    p2: { primary: true, rank: 2 },
    n1: { primary: false, rank: 1 },
    n2: { primary: false, rank: 2 },
  };
  const info = (k: string) => rank[k];
  assert.deepEqual(insertKey(["p1", "p3", "n1"], "p2", info), ["p1", "p2", "p3", "n1"]);
  assert.deepEqual(insertKey(["n1"], "p1", info), ["p1", "n1"]);
  assert.deepEqual(insertKey(["p1", "n1"], "n2", info), ["p1", "n1", "n2"]);
  assert.deepEqual(insertKey(["p1", "n1"], "n1", info), ["p1", "n1"]);
});

test("defaultSelectionPrimaryAware: tasarim basina ana gorsel isi tercih edilir ve ilk sira olur; max uygulanir", () => {
  const jobs = [
    { key: "d1:a", designId: "d1", mockupId: "a" },
    { key: "d1:b", designId: "d1", mockupId: "b" },
    { key: "d2:a", designId: "d2", mockupId: "a" },
    { key: "d2:b", designId: "d2", mockupId: "b" },
    { key: "d3:a", designId: "d3", mockupId: "a" },
  ];
  const mockups = new Map([
    ["a", { isPrimary: false, rank: 1 }],
    ["b", { isPrimary: true, rank: 2 }],
  ]);
  // d3 icin b uyumsuz (is yok) -> a; ana gorsel (b) olanlar once
  assert.deepEqual(defaultSelectionPrimaryAware(jobs, mockups, 20), ["d1:b", "d2:b", "d3:a"]);
  assert.deepEqual(defaultSelectionPrimaryAware(jobs, mockups, 2), ["d1:b", "d2:b"]);
  // ana gorsel yoksa eski davranis: tasarim basina ilk is
  const none = new Map([["a", { isPrimary: false, rank: 1 }], ["b", { isPrimary: false, rank: 2 }]]);
  assert.deepEqual(defaultSelectionPrimaryAware(jobs, none, 20), ["d1:a", "d2:a", "d3:a"]);
});

test("filtreler: bos = hepsi; boyutlar arasi VE, boyut icinde VEYA; turu bos mockup tur filtresiyle elenir", () => {
  const a = m("Short Sleeve", ["Unisex"], ["Ön"], ["Ön"]);
  const b = m("Long Sleeve", ["Kadın", "Unisex"], ["Model"], ["Ön", "Cep"]);
  const c = m("", [], [], []);
  assert.ok(!hasActiveFilters(EMPTY_MOCKUP_FILTERS));
  assert.ok([a, b, c].every((x) => mockupMatchesFilters(x, EMPTY_MOCKUP_FILTERS)));
  assert.ok(mockupMatchesFilters(b, { ...EMPTY_MOCKUP_FILTERS, garmentTypes: ["Long Sleeve", "Hoodie"] }));
  assert.ok(!mockupMatchesFilters(a, { ...EMPTY_MOCKUP_FILTERS, garmentTypes: ["Long Sleeve"] }));
  assert.ok(!mockupMatchesFilters(c, { ...EMPTY_MOCKUP_FILTERS, garmentTypes: ["Long Sleeve"] }));
  assert.ok(mockupMatchesFilters(b, { ...EMPTY_MOCKUP_FILTERS, genders: ["Kadın"] }));
  assert.ok(!mockupMatchesFilters(a, { ...EMPTY_MOCKUP_FILTERS, genders: ["Kadın"] }));
  assert.ok(mockupMatchesFilters(b, { garmentTypes: ["Long Sleeve"], genders: ["Unisex"], views: ["Model"], placements: ["Cep"] }));
  assert.ok(!mockupMatchesFilters(b, { garmentTypes: ["Long Sleeve"], genders: ["Unisex"], views: ["Ön"], placements: [] }));
});

test("visibleKeys + selectVisible/clearVisible: yalnizca gorunenler uzerinde calisir", () => {
  const mockups = new Map([
    ["a", m("Short Sleeve", [], ["Ön"], [])],
    ["b", m("Long Sleeve", [], ["Ön"], [], true, 2)],
    ["c", m("Long Sleeve", [], ["Arka"], [])],
  ]);
  const images = [
    { key: "k1", mockupId: "a" },
    { key: "k2", mockupId: "b" },
    { key: "k3", mockupId: "c" },
  ];
  const info = (k: string) => {
    const mm = mockups.get(images.find((i) => i.key === k)!.mockupId)!;
    return { primary: mm.isPrimary, rank: mm.rank };
  };
  assert.deepEqual(visibleKeys(images, mockups, EMPTY_MOCKUP_FILTERS), ["k1", "k2", "k3"]);
  const longOnly = visibleKeys(images, mockups, { ...EMPTY_MOCKUP_FILTERS, garmentTypes: ["Long Sleeve"] });
  assert.deepEqual(longOnly, ["k2", "k3"]);
  // k1 zaten secili (gizli); tumunu sec yalnizca gorunenleri ekler, ana gorsel (k2) ana blokta
  assert.deepEqual(selectVisible(["k1"], longOnly, 20, info), ["k2", "k1", "k3"]);
  // kontenjan
  assert.deepEqual(selectVisible(["k1"], longOnly, 2, info), ["k2", "k1"]);
  // temizle gizli secime dokunmaz
  assert.deepEqual(clearVisible(["k2", "k1", "k3"], longOnly), ["k1"]);
});

test("collectFilterOptions: tekrarsiz, bos degerler atilir", () => {
  const o = collectFilterOptions([m("Long Sleeve", ["Kadın"], ["Ön", "Model"], ["Ön"]), m("", ["Kadın", "Erkek"], ["Ön"], ["Cep"])]);
  assert.deepEqual(o, { garmentTypes: ["Long Sleeve"], genders: ["Kadın", "Erkek"], views: ["Ön", "Model"], placements: ["Ön", "Cep"] });
});
