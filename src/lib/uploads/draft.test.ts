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
