import assert from "node:assert/strict";
import { test } from "node:test";
import { asAngle, garmentShape, placesForModel, toPlacementRoles, valueLabelKey } from "./placements";

test("giysi bicimi: kisa kol, uzun kol, alt giyim", () => {
  assert.equal(garmentShape("T-shirt"), "short");
  assert.equal(garmentShape("Long Sleeve"), "long");
  assert.equal(garmentShape("Sweatshirt"), "long");
  assert.equal(garmentShape("Hoodie"), "long");
  assert.equal(garmentShape("Shorts"), "bottom");
  assert.equal(garmentShape("Short Sleeve Tee"), "short");
});

test("tasarim yerleri modele gore: kisa kolda omuz, uzun kolda kol ic/dis", () => {
  const short = placesForModel("T-shirt");
  assert.ok(short.includes("shoulder_right") && !short.includes("sleeve"));
  const long = placesForModel("Hoodie");
  assert.ok(long.includes("sleeve_left_inner") && !long.includes("shoulder_left"));
  assert.deepEqual(placesForModel("Shorts"), ["front", "back", "pocket"]);
});

test("eski metin degerleri rol kimliklerine cevrilir (sirali, tekrarsiz)", () => {
  assert.deepEqual(toPlacementRoles(["Arka", "Ön", "Sağ Kol", "front", "Bilinmeyen"]), ["front", "back", "sleeve"]);
  assert.equal(asAngle("close_pocket"), "close_pocket");
  assert.equal(asAngle("yan"), "");
  assert.equal(valueLabelKey("front"), "ctlg.place.front");
  assert.equal(valueLabelKey("Female"), "ctlg.gender.Female");
  assert.equal(valueLabelKey("Flat lay"), null);
});
