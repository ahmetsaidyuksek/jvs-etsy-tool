import assert from "node:assert/strict";
import { test } from "node:test";
import { isVideoDurationOk, mockupFileName, nextSeq, photoFileName, prepareMediaSchema, sanitizeName, videoFileName } from "./types";

test("dosya adlari", () => {
  assert.equal(photoFileName(1, "image/jpeg"), "Sabit - 01.jpg");
  assert.equal(photoFileName(12, "image/png"), "Sabit - 12.png");
  assert.equal(videoFileName("video/mp4"), "Video.mp4");
  assert.equal(mockupFileName("Ice Blue", "Ön", 1, "image/png"), "Ice Blue - Ön - 01.png");
  assert.equal(mockupFileName("A/B:C", "x*y?", 2, "image/webp"), "A B C - x y - 02.webp");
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
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "mockup", mimeType: "image/png", colorValue: "Black", viewLabel: "Ön" }).success, true);
  assert.equal(prepareMediaSchema.safeParse({ ...base, kind: "photo", mimeType: "image/png", size: 101 * 1024 * 1024 }).success, false);
});
