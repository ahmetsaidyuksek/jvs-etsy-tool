import assert from "node:assert/strict";
import { test } from "node:test";
import { isVideoDurationOk, mockupFieldsOf, mockupFileName, nextSeq, photoFileName, planMockupNames, prepareMediaSchema, sanitizeName, uniqueFileName, videoFileName } from "./types";
import { planTrackedFiles } from "../sync-ops/kinds/files-plan";

const P = { colorValue: "Black", genders: [] as string[], placements: [] as string[], views: [] as string[], viewNote: "" };

test("dosya adlari", () => {
  assert.equal(photoFileName(1, "image/jpeg"), "Sabit - 01.jpg");
  assert.equal(photoFileName(12, "image/png"), "Sabit - 12.png");
  assert.equal(videoFileName("video/mp4"), "Video.mp4");
  assert.equal(mockupFileName({ ...P, colorValue: "Ice Blue", views: ["Ön"] }, "image/png"), "Ice Blue - Ön.png");
  assert.equal(mockupFileName({ ...P, colorValue: "Blossom", genders: ["Kadın"], placements: ["Ön", "Arka"], views: ["Model"], viewNote: "plaj" }, "image/jpeg"), "Blossom - Kadın - Ön + Arka - Model - plaj.jpg");
  assert.equal(mockupFileName({ ...P, colorValue: "Blossom", genders: ["Kadın", "Erkek"], viewNote: "  " }, "image/webp"), "Blossom - Kadın + Erkek.webp");
  assert.equal(mockupFileName({ ...P, colorValue: "A/B:C", views: ["x*y?"], viewNote: "n/o" }, "image/png"), "A B C - x y - n o.png");
  assert.equal(mockupFileName({ ...P, colorValue: "" }, "image/png"), "Renk.png");
});

test("sanitizeName", () => {
  assert.equal(sanitizeName("  a\\b/c  "), "a b c");
  assert.equal(sanitizeName("...gizli"), "gizli");
  assert.equal(sanitizeName("x".repeat(100), 10).length, 10);
});

test("nextSeq bosluk doldurur, buyuk/kucuk harf duyarsiz", () => {
  const names = ["Sabit - 01.jpg", "SABIT - 03.jpg"];
  assert.equal(nextSeq(names, (n) => photoFileName(n, "image/jpeg")), 2);
  assert.equal(nextSeq([], (n) => photoFileName(n, "image/jpeg")), 1);
});

test("video suresi 5-15 sn", () => {
  assert.equal(isVideoDurationOk(4.9), false);
  assert.equal(isVideoDurationOk(5), true);
  assert.equal(isVideoDurationOk(15), true);
  assert.equal(isVideoDurationOk(15.1), false);
  assert.equal(isVideoDurationOk(undefined), false);
});

const base = { profileId: "p", origin: "http://x", name: "a", size: 10 };

test("prepareMediaSchema: video suresi ve tur kontrolu", () => {
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "video", mimeType: "video/mp4", durationSec: 10 }).success, true);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "video", mimeType: "video/mp4", durationSec: 20 }).success, false);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "video", mimeType: "video/mp4" }).success, false);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "video", mimeType: "image/png", durationSec: 10 }).success, false);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "photo", mimeType: "video/mp4" }).success, false);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "photo", mimeType: "image/png" }).success, true);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "mockup", mimeType: "image/png" }).success, false);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "mockup", mimeType: "image/png", colorValue: "Black", views: ["Ön"] }).success, true);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "photo", mimeType: "image/png", size: 101 * 1024 * 1024 }).success, false);
});

test("uniqueFileName: cakisma eki, buyuk/kucuk harf duyarsiz", () => {
  assert.equal(uniqueFileName("Black - Ön.jpg", []), "Black - Ön.jpg");
  assert.equal(uniqueFileName("Black - Ön.jpg", ["black - ön.JPG"]), "Black - Ön (2).jpg");
  assert.equal(uniqueFileName("Black - Ön.jpg", ["Black - Ön.jpg", "Black - Ön (2).jpg"]), "Black - Ön (3).jpg");
});

const row = (id: string, view: string, note: string, createdAt: number, rank = 1, mimeType = "image/jpeg") => ({ id, ...P, views: [view], viewNote: note, mimeType, rank, createdAt });

test("planMockupNames: eski adlar yeni kurala, cakisma createdAt/rank sirasiyla", () => {
  const m = planMockupNames([
    row("c", "Ön", "", 300),
    row("a", "Ön", "", 100),
    row("b", "Ön", "", 100, 2),
    row("d", "Arka", "detay", 50),
    row("e", "Ön", "", 400, 1, "image/png"),
  ]);
  assert.equal(m.get("a"), "Black - Ön.jpg");
  assert.equal(m.get("b"), "Black - Ön (2).jpg");
  assert.equal(m.get("c"), "Black - Ön (3).jpg");
  assert.equal(m.get("d"), "Black - Arka - detay.jpg");
  assert.equal(m.get("e"), "Black - Ön.png");
  assert.equal(new Set([...m.values()].map((v) => v.toLowerCase())).size, 5);
});

test("sync: beklenen ad ile eski Drive adi rename onerir; dogru ad degismez", () => {
  const names = planMockupNames([row("a", "Ön", "", 1), row("b", "Ön", "", 2)]);
  const plan = planTrackedFiles({
    kind: "profile-blank-mockups",
    title: "t",
    files: [
      { dbId: "a", label: "a", driveFileId: "da", status: "uploaded", expectedName: names.get("a") },
      { dbId: "b", label: "b", driveFileId: "db", status: "uploaded", expectedName: names.get("b") },
    ],
    remote: { da: { name: "Black - Ön - 01.jpg", trashed: false }, db: { name: "Black - Ön (2).jpg", trashed: false } },
  });
  const a = plan.items.find((i) => i.id === "a:fix");
  assert.equal(a?.action, "rename");
  assert.match(a?.detail ?? "", /Black - Ön\.jpg/);
  assert.equal(plan.items.find((i) => i.id === "b:ok")?.action, "unchanged");
});

test("mockupFieldsOf: bos views iken eski viewLabel tek gorunum sayilir", () => {
  const base = { viewNote: "", genders: "[]", placements: "[]" };
  assert.deepEqual(mockupFieldsOf({ ...base, viewLabel: "Eski", views: "[]" }).views, ["Eski"]);
  assert.deepEqual(mockupFieldsOf({ ...base, viewLabel: "Eski", views: '["Ön","Arka"]' }).views, ["Ön", "Arka"]);
  assert.deepEqual(mockupFieldsOf({ ...base, viewLabel: "", views: "bozuk" }).views, []);
});

test("prepareMediaSchema: mockup icin yalniz renk zorunlu, secimler sinirli", () => {
  const m = { ...base, kind: "mockup", mimeType: "image/png", colorValue: "Black" };
  assert.equal(prepareMediaSchema.safeParse(m).success, true);
  assert.equal(prepareMediaSchema.safeParse({ ...m, genders: ["Kadın"], placements: ["Ön"], views: ["Model"], viewNote: "x" }).success, true);
  assert.equal(prepareMediaSchema.safeParse({ ...m, viewNote: "x".repeat(41) }).success, false);
  assert.equal(prepareMediaSchema.safeParse({ ...m, views: ["x".repeat(41)] }).success, false);
});
