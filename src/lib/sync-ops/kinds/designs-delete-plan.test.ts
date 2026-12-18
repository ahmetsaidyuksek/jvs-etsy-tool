import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { designDeleteNote, planDesignDeletion } from "./designs-delete-plan";

const d = (id: string, number: number, roles: string[] = ["front"]) => ({ id, number, files: roles.map((r) => ({ id: `${id}-${r}`, role: r })) });

describe("tasarim silme karari", () => {
  test("arka dosya eksik -> yalnizca o satir silinir", () => {
    const o = planDesignDeletion({ designs: [d("a", 1, ["front", "back"])], missingFileIds: new Set(["a-back"]), listingCount: 0 });
    assert.deepEqual(o, { fileIds: ["a-back"], designIds: [], deleteSku: false, keepSkuDraft: false });
  });

  test("on dosya eksik -> tum tasarim; ayni tasarimin arka dosyasi ayrica listelenmez", () => {
    const o = planDesignDeletion({ designs: [d("a", 1, ["front", "back"]), d("b", 2)], missingFileIds: new Set(["a-front", "a-back"]), listingCount: 0 });
    assert.deepEqual(o.designIds, ["a"]);
    assert.deepEqual(o.fileIds, []);
    assert.equal(o.deleteSku, false);
  });

  test("son tasarim: ilan yoksa SKU silinir, ilan varsa taslak kalir", () => {
    const base = { designs: [d("a", 1)], missingFileIds: new Set(["a-front"]) };
    assert.equal(planDesignDeletion({ ...base, listingCount: 0 }).deleteSku, true);
    const k = planDesignDeletion({ ...base, listingCount: 2 });
    assert.equal(k.deleteSku, false);
    assert.equal(k.keepSkuDraft, true);
  });

  test("tum tasarimlarin on dosyasi eksik -> son tasarim sayilir; bir tanesi kaldiysa degil", () => {
    const designs = [d("a", 1), d("b", 2)];
    assert.equal(planDesignDeletion({ designs, missingFileIds: new Set(["a-front", "b-front"]), listingCount: 0 }).deleteSku, true);
    assert.equal(planDesignDeletion({ designs, missingFileIds: new Set(["a-front"]), listingCount: 0 }).deleteSku, false);
  });

  test("aciklama metni", () => {
    const o = planDesignDeletion({ designs: [d("a", 1)], missingFileIds: new Set(["a-front"]), listingCount: 0 });
    assert.match(designDeleteNote("front", o, 1), /SKU will also be deleted/);
    assert.match(designDeleteNote("back", o, 1), /remaining design files will stay/);
  });
});
