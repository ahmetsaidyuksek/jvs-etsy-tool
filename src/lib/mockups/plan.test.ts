// Çalıştırma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/mockups/plan.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PrintArea } from "./geometry";
import {
  composeListingImages,
  compatibleMockups,
  defaultSelection,
  generatedFileName,
  isToneCompatible,
  listingBudget,
  missingMockupTones,
  moveItem,
  outputSize,
  planRenders,
  type PlanColor,
  type PlanDesign,
  type PlanMockup,
} from "./plan";

const colors: PlanColor[] = [
  { value: "Black", shade: "dark" },
  { value: "White", shade: "light" },
  { value: "Navy", shade: "dark" },
];

const box = (id: string, role: PrintArea["role"]): PrintArea => ({ id, role, x: 0.2, y: 0.2, w: 0.5, h: 0.5, alignH: "center", alignV: "top" });
const mock = (id: string, colorValue: string, rank: number, areas: PrintArea[], viewLabel = "Ön"): PlanMockup => ({
  id,
  driveFileId: `drv-${id}`,
  colorValue,
  viewLabel,
  rank,
  width: 2000,
  height: 2400,
  printAreas: areas,
  garmentType: "",
  genders: [],
  placements: [],
  views: [],
  isPrimary: false,
});
const design = (id: string, number: number, inkTone: PlanDesign["inkTone"], roles: PlanDesign["files"][number]["role"][]): PlanDesign => ({
  id,
  number,
  inkTone,
  files: roles.map((role) => ({ role, driveFileId: `f-${id}-${role}` })),
});

const mockups = [
  mock("m-white-front", "White", 1, [box("a", "front")]),
  mock("m-black-front", "Black", 1, [box("a", "front")]),
  mock("m-black-back", "Black", 2, [box("a", "back")], "Arka"),
  mock("m-navy-both", "Navy", 1, [box("a", "front"), box("b", "sleeve")]),
];

test("ton uyumluluğu: açık mürekkep koyu tişörte, koyu mürekkep açık tişörte, any hepsine", () => {
  assert.equal(isToneCompatible("light", "dark"), true);
  assert.equal(isToneCompatible("light", "light"), false);
  assert.equal(isToneCompatible("dark", "light"), true);
  assert.equal(isToneCompatible("dark", "dark"), false);
  assert.equal(isToneCompatible("any", "light"), true);
  assert.equal(isToneCompatible("any", "dark"), true);
});

test("uyumluluk matrisi: tasarım x mockup", () => {
  const ids = (tone: PlanDesign["inkTone"]) => compatibleMockups({ inkTone: tone }, mockups, colors).map((m) => m.id);
  assert.deepEqual(ids("light"), ["m-black-front", "m-black-back", "m-navy-both"]);
  assert.deepEqual(ids("dark"), ["m-white-front"]);
  assert.deepEqual(ids("any"), ["m-black-front", "m-black-back", "m-white-front", "m-navy-both"]);
});

test("kutu rolü -> dosya: eşleşen çizilir, dosyası olmayan kutu atlanır", () => {
  const d = design("d1", 1, "light", ["front", "sleeve"]);
  const { jobs } = planRenders([d], mockups, colors);
  const byMockup = Object.fromEntries(jobs.map((j) => [j.mockupId, j.items.map((i) => `${i.areaId}:${i.role}:${i.driveFileId}`)]));
  // arka kutulu mockup: arka dosya yok -> hiç kutu dosya almadı -> mockup atlanır
  assert.equal(byMockup["m-black-back"], undefined);
  assert.deepEqual(byMockup["m-black-front"], ["a:front:f-d1-front"]);
  assert.deepEqual(byMockup["m-navy-both"], ["a:front:f-d1-front", "b:sleeve:f-d1-sleeve"]);
});

test("kol kutusu dosyasız kalırsa yalnızca ön çizilir; hiç kutu dosyasızsa tasarım atlanır", () => {
  const onlyFront = design("d1", 1, "light", ["front"]);
  const { jobs } = planRenders([onlyFront], mockups, colors);
  assert.deepEqual(jobs.find((j) => j.mockupId === "m-navy-both")!.items.map((i) => i.role), ["front"]);

  const noMatch = design("d2", 2, "dark", ["back"]); // koyu mürekkep -> yalnızca beyaz ön mockup; arka dosya ön kutuya basılmaz
  const r = planRenders([noMatch], mockups, colors);
  assert.equal(r.jobs.length, 0);
  assert.deepEqual(r.skipped, [{ designId: "d2", designNumber: 2, reason: "no-matching-files" }]);

  const noCompat = design("d3", 3, "dark", ["front"]);
  const r2 = planRenders([noCompat], [mockups[1]], colors);
  assert.deepEqual(r2.skipped, [{ designId: "d3", designNumber: 3, reason: "no-compatible-mockup" }]);
});

test("işler tasarım numarasına, sonra mockup sırasına göre dizilir", () => {
  const ds = [design("d2", 2, "any", ["front"]), design("d1", 1, "any", ["front"])];
  const { jobs } = planRenders(ds, mockups, colors);
  assert.deepEqual(
    jobs.map((j) => j.key),
    ["d1:m-black-front", "d1:m-white-front", "d1:m-navy-both", "d2:m-black-front", "d2:m-white-front", "d2:m-navy-both"],
  );
});

test("varsayılan seçim: her tasarımın ilk uyumlu mockup'ı, tasarım sırasında", () => {
  const ds = [design("d1", 1, "light", ["front"]), design("d2", 2, "dark", ["front"]), design("d3", 3, "any", ["front"])];
  const { jobs } = planRenders(ds, mockups, colors);
  assert.deepEqual(defaultSelection(jobs), ["d1:m-black-front", "d2:m-white-front", "d3:m-black-front"]);
  assert.deepEqual(defaultSelection(jobs, 2), ["d1:m-black-front", "d2:m-white-front"]);
});

test("20 görsel bütçesi: sabit fotoğraflar düşülür", () => {
  assert.deepEqual(listingBudget(5, 10), { limit: 20, fixed: 5, selected: 10, total: 15, slots: 15, remaining: 5, over: false });
  assert.equal(listingBudget(5, 15).over, false);
  assert.equal(listingBudget(5, 16).over, true);
  assert.equal(listingBudget(19, 1).remaining, 0);
  assert.equal(listingBudget(25, 0).slots, 0);
});

test("sabit fotoğraflar mockup'lardan önce/sonra", () => {
  assert.deepEqual(
    composeListingImages(["m1", "m2"], ["f1", "f2"], "after").map((x) => x.item),
    ["m1", "m2", "f1", "f2"],
  );
  assert.deepEqual(
    composeListingImages(["m1", "m2"], ["f1", "f2"], "before").map((x) => `${x.kind}:${x.item}`),
    ["fixed:f1", "fixed:f2", "mockup:m1", "mockup:m2"],
  );
});

test("yukarı/aşağı taşıma", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 1, -1), ["b", "a", "c"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 1, 1), ["a", "c", "b"]);
  assert.deepEqual(moveItem(["a", "b"], 0, -1), ["a", "b"]);
});

test("dosya adı: <SKU> - <no> - <renk> - <görünüm>.jpg, temizlenir, çakışmada - 2 eklenir", () => {
  const taken = new Set<string>();
  assert.equal(generatedFileName("CHR-0001", 1, "Black", "Ön", taken), "CHR-0001 - 1 - Black - Ön.jpg");
  assert.equal(generatedFileName("CHR-0001", 1, "Black", "Ön", taken), "CHR-0001 - 1 - Black - Ön - 2.jpg");
  assert.equal(generatedFileName("CHR-0001", 1, "black", "ön", taken), "CHR-0001 - 1 - black - ön - 3.jpg", "büyük/küçük harf farkı da çakışma sayılır");
  assert.equal(generatedFileName("CHR-0001", 2, "Navy/Blue", 'Yan: "kol"', new Set()), "CHR-0001 - 2 - Navy Blue - Yan kol.jpg");
  const pre = new Set(["chr-0001 - 1 - black - ön.jpg", "chr-0001 - 1 - black - ön - 2.jpg"]);
  assert.equal(generatedFileName("CHR-0001", 1, "Black", "Ön", pre), "CHR-0001 - 1 - Black - Ön - 3.jpg");
});

test("çıktı boyutu: yerel boyut, uzun kenar 3000 ile sınırlı, büyütme yok", () => {
  assert.deepEqual(outputSize(2000, 2400), { width: 2000, height: 2400 });
  assert.deepEqual(outputSize(3000, 2000), { width: 3000, height: 2000 });
  assert.deepEqual(outputSize(8000, 6000), { width: 3000, height: 2250 });
  assert.deepEqual(outputSize(3000, 6000), { width: 1500, height: 3000 });
  assert.deepEqual(outputSize(5000, 4000), { width: 3000, height: 2400 });
});

test("profilde eksik mockup tonları", () => {
  assert.deepEqual(missingMockupTones(["light", "dark"], { light: 2, dark: 0 }), ["light"]);
  assert.deepEqual(missingMockupTones(["dark"], { light: 0, dark: 3 }), ["dark"]);
  assert.deepEqual(missingMockupTones(["any"], { light: 0, dark: 0 }), ["any"]);
  assert.deepEqual(missingMockupTones(["light", "any"], { light: 0, dark: 1 }), []);
});

test("yeni yerlesimler: her kutu KENDI rolunun dosyasini basar (yedek yok)", () => {
  const m = mock("m-all", "Black", 1, [box("f", "front"), box("so", "sleeve"), box("sl", "sleeve_left_outer"), box("c", "collar"), box("ri", "sleeve_right_inner")]);
  const d = design("d1", 1, "any", ["front", "sleeve_left_outer", "collar", "sleeve"]);
  const { jobs } = planRenders([d], [m], colors);
  assert.deepEqual(
    jobs[0].items.map((i) => `${i.areaId}:${i.driveFileId}`),
    ["f:f-d1-front", "so:f-d1-sleeve", "sl:f-d1-sleeve_left_outer", "c:f-d1-collar"], // sag kol ici dosyasiz -> atlanir
  );
});

test("çok kişili mockup: her kutu kendi kişisinin tasarımını alır; kişisiz tasarım yedek; tek iş", () => {
  const fam = mock("m-family", "White", 1, [
    { ...box("d", "front"), person: "dad" },
    { ...box("m", "front"), person: "mom" },
    { ...box("k", "front"), person: "girl" },
  ]);
  const dad = { ...design("dad", 1, "any", ["front"]), person: "dad" };
  const mom = { ...design("mom", 2, "any", ["front"]), person: "mom" };
  const gen = design("gen", 3, "any", ["front"]);
  const { jobs } = planRenders([dad, mom, gen], [fam, mock("m-single", "White", 2, [box("a", "front")])], colors);
  const group = jobs.filter((j) => j.mockupId === "m-family");
  assert.equal(group.length, 1);
  assert.deepEqual(group[0].items.map((i) => i.driveFileId), ["f-dad-front", "f-mom-front", "f-gen-front"]);
  // tek kisilik mockup her tasarimla ayri cizilir
  assert.equal(jobs.filter((j) => j.mockupId === "m-single").length, 3);
});

test("kişiye atanmış tasarım yoksa çok kişili mockup her tasarımla (matching) çizilir", () => {
  const fam = mock("m-family", "White", 1, [{ ...box("d", "front"), person: "dad" }, { ...box("m", "front"), person: "mom" }]);
  const { jobs } = planRenders([design("a", 1, "any", ["front"]), design("b", 2, "any", ["front"])], [fam], colors);
  assert.equal(jobs.length, 2);
  assert.ok(jobs.every((j) => j.items.length === 2));
});
