// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/profile-media/import-plan.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkMediaLimits, checkPickedVideoDuration, classifyPicked } from "./import-plan";

describe("Picker medya siniflandirma ve limitler", () => {
  test("tur siniflandirma: png/jpg foto, webp image, mp4/mov video, digerleri red", () => {
    assert.equal(classifyPicked("image/png").kind, "photo");
    assert.equal(classifyPicked("image/jpeg").kind, "photo");
    assert.equal(classifyPicked("image/webp").kind, "image");
    assert.equal(classifyPicked("video/mp4").kind, "video");
    assert.equal(classifyPicked("video/quicktime").kind, "video");
    assert.equal(classifyPicked("application/pdf").kind, "rejected");
    assert.equal(classifyPicked("image/png", 101 * 1024 * 1024).kind, "rejected");
  });

  test("foto <= 19, tek video", () => {
    assert.equal(checkMediaLimits({ photos: 18, hasVideo: false }, { photos: 1, videos: 0 }), null);
    assert.match(checkMediaLimits({ photos: 18, hasVideo: false }, { photos: 2, videos: 0 })!, /Up to 19/);
    assert.match(checkMediaLimits({ photos: 0, hasVideo: true }, { photos: 0, videos: 1 })!, /existing profile video/);
    assert.match(checkMediaLimits({ photos: 0, hasVideo: false }, { photos: 0, videos: 2 })!, /one video/);
  });

  test("video suresi 5-15 sn, bilinmiyorsa uyari", () => {
    assert.equal(checkPickedVideoDuration(10).error, null);
    assert.notEqual(checkPickedVideoDuration(3).error, null);
    assert.notEqual(checkPickedVideoDuration(20).error, null);
    assert.deepEqual(checkPickedVideoDuration(null), { error: null, unknown: true });
  });
});
