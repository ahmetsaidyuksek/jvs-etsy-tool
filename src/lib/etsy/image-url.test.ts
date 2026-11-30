import assert from "node:assert/strict";
import { test } from "node:test";
import { etsyImageSize } from "./image-url";

test("etsyImageSize: tam boydan kucuge, baska adres aynen", () => {
  const full = "https://i.etsystatic.com/123/r/il/ab12cd/456/il_fullxfull.456_xyz.jpg";
  assert.equal(etsyImageSize(full, "170x135"), "https://i.etsystatic.com/123/r/il/ab12cd/456/il_170x135.456_xyz.jpg");
  assert.equal(etsyImageSize("https://i.etsystatic.com/1/r/il/a/2/il_570xN.2_q.jpg", "75x75"), "https://i.etsystatic.com/1/r/il/a/2/il_75x75.2_q.jpg");
  assert.equal(etsyImageSize("https://example.com/il_fullxfull.1.jpg", "75x75"), "https://example.com/il_fullxfull.1.jpg");
  assert.equal(etsyImageSize("blob:abc", "75x75"), "blob:abc");
});
