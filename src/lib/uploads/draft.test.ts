// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/uploads/draft.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { addFiles, attachOrphan, emptyDraft, mergeSkus, moveDesign, splitDesign, type DraftFile } from "./draft";

let c = 0;
const newId = (p: string) => `${p}${++c}`;
const f = (name: string): DraftFile<string> => ({ id: newId("f"), handle: name, name });
const opts = { sectionId: "sec", inkTone: "any" as const, newId };

test("her ön dosya kendi SKU'su; arka/kol adından eşleşir", () => {
  const s = addFiles(emptyDraft<string>(), [f("kedi.png"), f("kedi_arka.png"), f("kopek_front.png"), f("kopek_kol.png"), f("yalniz_back.png")], opts);
  assert.equal(s.skus.length, 2);
  assert.equal(s.skus[0].designs[0].back?.name, "kedi_arka.png");
  assert.equal(s.skus[1].designs[0].sleeve?.name, "kopek_kol.png");
  assert.equal(s.orphans.length, 1);
  const withFront = addFiles(s, [f("yalniz.png")], opts);
  assert.equal(withFront.orphans.length, 0, "sonradan gelen ön dosya eşleşmeyeni bağlar");
  assert.equal(withFront.skus[2].designs[0].back?.name, "yalniz_back.png");
});

test("birleştir / ayır / sırala", () => {
  let s = addFiles(emptyDraft<string>(), [f("a.png"), f("b.png"), f("c.png")], opts);
  const ids = s.skus.map((x) => x.id);
  s = mergeSkus(s, new Set([ids[0], ids[2]]));
  assert.equal(s.skus.length, 2);
  assert.deepEqual(s.skus[0].designs.map((d) => d.front.name), ["a.png", "c.png"]);
  s = moveDesign(s, s.skus[0].designs[1].id, -1);
  assert.deepEqual(s.skus[0].designs.map((d) => d.front.name), ["c.png", "a.png"]);
  s = splitDesign(s, s.skus[0].designs[0].id, "newsku");
  assert.deepEqual(s.skus.map((x) => x.designs.map((d) => d.front.name)), [["a.png"], ["c.png"], ["b.png"]]);
  assert.equal(s.skus[1].id, "newsku");
});

test("eşleşmeyeni elle bağla", () => {
  let s = addFiles(emptyDraft<string>(), [f("x.png"), f("zzz_arka.png")], opts);
  assert.equal(s.orphans.length, 1);
  s = attachOrphan(s, s.orphans[0].id, s.skus[0].designs[0].id);
  assert.equal(s.orphans.length, 0);
  assert.equal(s.skus[0].designs[0].back?.name, "zzz_arka.png");
});

import { changeFileRole, detachFile, moveDesignToSku, moveFile, regroupByFolder, type DraftDesign } from "./draft";

type H = { folder: string | null };
const hf = (name: string, folder: string | null): DraftFile<H> => ({ id: newId("f"), handle: { folder }, name });
const folderOf = (d: DraftDesign<H>) => d.front.handle.folder;
const fopts = { sectionId: "sec", inkTone: "any" as const, newId, keyScope: (x: DraftFile<unknown>) => (x.handle as H).folder ?? "" };

test("klasor birakma: farkli klasordeki ayni ad ayri tasarim; arka dosya kendi klasorundeki ile eslesir", () => {
  const s = addFiles(emptyDraft<H>(), [hf("a.png", "K/A"), hf("a.png", "K/B"), hf("a_back.png", "K/B")], fopts);
  assert.equal(s.skus.flatMap((x) => x.designs).length, 2);
  assert.equal(s.skus[0].designs[0].back, null);
  assert.equal(s.skus[1].designs[0].back?.name, "a_back.png");
});

test("regroupByFolder: alt klasor = SKU; tek SKU; 30'da bol", () => {
  const files = [hf("b.png", "K/B"), hf("a.png", "K/A"), hf("c.png", "K/A"), hf("tek.png", null)];
  const base = addFiles(emptyDraft<H>(), files, fopts);
  const ro = { maxPerSku: 30, newId };
  const per = regroupByFolder(base, folderOf, { ...ro, perFolder: true });
  assert.deepEqual(per.state.skus.map((x) => x.designs.map((d) => d.front.name)), [["tek.png"], ["a.png", "c.png"], ["b.png"]]);
  const one = regroupByFolder(per.state, folderOf, { ...ro, perFolder: false });
  assert.deepEqual(one.state.skus.map((x) => x.designs.map((d) => d.front.name)), [["tek.png"], ["a.png", "b.png", "c.png"]]);

  const many = addFiles(emptyDraft<H>(), Array.from({ length: 65 }, (_, i) => hf(`d${i + 1}.png`, "K")), fopts);
  const split = regroupByFolder(many, folderOf, { ...ro, perFolder: false });
  assert.deepEqual(split.state.skus.map((x) => x.designs.length), [30, 30, 5]);
  assert.equal(split.notices.length, 1);
  assert.equal(split.state.skus[0].designs[1].front.name, "d2.png", "dogal sira");
  const perSplit = regroupByFolder(many, folderOf, { ...ro, perFolder: true });
  assert.deepEqual(perSplit.state.skus.map((x) => x.designs.length), [30, 30, 5]);
});

test("dosya tasi / rol degistir / ayir / baska SKU'ya tasi", () => {
  let s = addFiles(emptyDraft<string>(), [f("x.png"), f("y.png"), f("y_arka.png")], { ...opts, intoSkuId: "one" });
  const [dx, dy] = s.skus[0].designs;
  // y'nin on dosyasi arka dosya tasidigi icin tasinamaz
  assert.equal(moveFile(s, dy.front.id, dx.id, "back"), s);
  // x'in on dosyasi y'nin kol yuvasina birlesir
  s = moveFile(s, dx.front.id, dy.id, "sleeve");
  assert.equal(s.skus[0].designs.length, 1);
  assert.equal(s.skus[0].designs[0].sleeve?.name, "x.png");
  s = changeFileRole(s, dy.id, "back", "sleeve");
  assert.equal(s.skus[0].designs[0].back?.name, "y_arka.png", "kol dolu: degismez");
  s = detachFile(s, dy.id, "back", "newd");
  assert.deepEqual(s.skus[0].designs.map((d) => d.front.name), ["y.png", "y_arka.png"]);
  assert.equal(s.skus[0].designs[0].back, null);
  const two = { ...s, skus: [...s.skus, { id: "other", sectionId: "sec", sectionTouched: false, designs: [] }] };
  const moved = moveDesignToSku(two, "newd", "other", 30);
  assert.equal(moved.skus.find((x) => x.id === "other")?.designs.length, 1);
  assert.equal(moveDesignToSku(two, "newd", "other", 0), two, "hedef dolu");
});

test("7 yerlesim: yeni roller adindan eslesir; her rol icin en fazla bir dosya", () => {
  const s = addFiles(
    emptyDraft<string>(),
    [f("a.png"), f("a_yaka.png"), f("a_solkol.png"), f("a_sagkolic.png"), f("a_solkolic.png"), f("a_kol.png"), f("a_arka.png"), f("a_collar.png")],
    opts,
  );
  const d = s.skus[0].designs[0];
  assert.equal(d.collar?.name, "a_yaka.png");
  assert.equal(d.sleeve_left_outer?.name, "a_solkol.png");
  assert.equal(d.sleeve_right_inner?.name, "a_sagkolic.png");
  assert.equal(d.sleeve_left_inner?.name, "a_solkolic.png");
  assert.equal(d.sleeve?.name, "a_kol.png");
  assert.equal(d.back?.name, "a_arka.png");
  assert.equal(s.orphans.length, 1, "ikinci yaka dosyasi eslesmeyen olur");
  assert.equal(s.orphans[0].role, "collar");
});
