// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/uploads/grouping.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { chunk, folderOfPath, groupByFolder, naturalCompare, parseDesignFile } from "./grouping";

test("rol belirteci yalnizca sondaki belirtec; ayiricilar _ - bosluk, buyuk/kucuk harf duyarsiz", () => {
  assert.deepEqual(parseDesignFile("summer_vibes_back.png"), { key: "summer vibes", role: "back" });
  assert.deepEqual(parseDesignFile("summer_vibes.png"), { key: "summer vibes", role: "front" });
  assert.deepEqual(parseDesignFile("Summer-Vibes-FRONT.PNG"), { key: "summer vibes", role: "front" });
  assert.deepEqual(parseDesignFile("kedi arka.jpg"), { key: "kedi", role: "back" });
  assert.deepEqual(parseDesignFile("kedi_Kol.webp"), { key: "kedi", role: "sleeve" });
  // tek "s" harfi artik rol sayilmaz (belirsizdi)
  assert.deepEqual(parseDesignFile("kedi-s.png"), { key: "kedi s", role: "front" });
  assert.deepEqual(parseDesignFile("kedi_f.png"), { key: "kedi", role: "front" });
  assert.deepEqual(parseDesignFile("kedi_ön.png"), { key: "kedi", role: "front" });
  assert.deepEqual(parseDesignFile("kedi on.png"), { key: "kedi", role: "front" });
  assert.deepEqual(parseDesignFile("kedi_b.png"), { key: "kedi", role: "back" });
  // ortadaki belirtec rol sayilmaz
  assert.deepEqual(parseDesignFile("back_to_school.png"), { key: "back to school", role: "front" });
  assert.deepEqual(parseDesignFile("back.png"), { key: "back", role: "front" });
});

test("yeni yerlesim belirtecleri: kol / yaka; sag = sleeve, sol = sleeve_left_outer", () => {
  const role = (n: string) => parseDesignFile(n).role;
  for (const t of ["sleeve", "kol", "sagkol", "rightsleeve", "sleeveright", "sag", "sağ"]) assert.equal(role(`kedi_${t}.png`), "sleeve", t);
  for (const t of ["solkol", "leftsleeve", "sleeveleft", "sol"]) assert.equal(role(`kedi_${t}.png`), "sleeve_left_outer", t);
  for (const t of ["sagkolic", "sağkolic", "sağkoliç", "rightinner"]) assert.equal(role(`kedi_${t}.png`), "sleeve_right_inner", t);
  for (const t of ["solkolic", "solkoliç", "leftinner"]) assert.equal(role(`kedi_${t}.png`), "sleeve_left_inner", t);
  for (const t of ["yaka", "collar", "neck", "YAKA"]) assert.equal(role(`kedi_${t}.png`), "collar", t);
  assert.deepEqual(parseDesignFile("Kedi Sol Kol.png"), { key: "kedi sol", role: "sleeve" }); // yalniz son belirtec: "kol"
  assert.deepEqual(parseDesignFile("kedi-SOLKOLIC.png"), { key: "kedi", role: "sleeve_left_inner" });
  // prototip anahtarlari rol degildir
  assert.equal(role("kedi_constructor.png"), "front");
});

test("klasor yardimcilari", () => {
  assert.equal(folderOfPath("Kok/Alt/x.png"), "Kok/Alt");
  assert.equal(folderOfPath("x.png"), "");
  assert.equal(naturalCompare("t2", "t10") < 0, true);
});

test("groupByFolder: tek grup / klasor basina grup", () => {
  const items = [
    { n: "a", f: "K/B" },
    { n: "b", f: "K/A" },
    { n: "c", f: "K/B" },
  ];
  assert.deepEqual(groupByFolder(items, (i) => i.f, false).map((g) => g.items.length), [3]);
  const per = groupByFolder(items, (i) => i.f, true);
  assert.deepEqual(per.map((g) => [g.folder, g.items.map((i) => i.n)]), [["K/A", ["b"]], ["K/B", ["a", "c"]]]);
});

test("chunk 30'luk parcalar", () => {
  const parts = chunk(Array.from({ length: 65 }, (_, i) => i), 30);
  assert.deepEqual(parts.map((p) => p.length), [30, 30, 5]);
});

test("yeni yerlesim belirtecleri: cep / sag omuz / sol omuz", () => {
  const role = (n: string) => parseDesignFile(n).role;
  for (const t of ["cep", "pocket", "CEP"]) assert.equal(role(`kedi_${t}.png`), "pocket", t);
  for (const t of ["sagomuz", "sağomuz", "rightshoulder", "shoulderright"]) assert.equal(role(`kedi_${t}.png`), "shoulder_right", t);
  for (const t of ["solomuz", "leftshoulder", "shoulderleft"]) assert.equal(role(`kedi_${t}.png`), "shoulder_left", t);
  assert.deepEqual(parseDesignFile("kedi-cep.png"), { key: "kedi", role: "pocket" });
});
