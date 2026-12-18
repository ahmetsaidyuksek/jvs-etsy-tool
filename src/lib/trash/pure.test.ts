// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/trash/pure.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { confirmationRequirement, isConfirmed } from "./confirm";
import { adjustDesignQuestionJson, newNumbers, remapDesignSnapshot, renumberMockupFileName } from "./design-sync";
import { deleteEtsyDrafts, type EtsyDraftPort } from "./etsy-drafts";
import { addPatch, addRows, countsOf, daysLeft, emptySnapshot, expiresAtFrom, parseSnapshot, serializeSnapshot } from "./model";
import { emptyRestoreState, markNeverSent, resolveRestore } from "./resolve";

describe("onay kurallari", () => {
  test("herhangi bir bolum silme onay metni ister; tek bolumde ad, cokta SIL", () => {
    const one = confirmationRequirement({ kind: "section", itemCount: 1, sectionName: "Halloween" });
    assert.deepEqual([one.required, one.phrase], [true, "Halloween"]);
    const many = confirmationRequirement({ kind: "section", itemCount: 3 });
    assert.equal(many.phrase, "SIL");
  });
  test("10+ oge SIL ister, 9 istemez", () => {
    assert.equal(confirmationRequirement({ kind: "listing", itemCount: 10 }).phrase, "SIL");
    assert.equal(confirmationRequirement({ kind: "listing", itemCount: 9 }).required, false);
    assert.equal(confirmationRequirement({ kind: "sku", itemCount: 1 }).required, false);
  });
  test("isConfirmed: buyuk/kucuk harf ve Turkce i/İ toleransi; ad tam eslesmeli", () => {
    const sil = confirmationRequirement({ kind: "listing", itemCount: 12 });
    assert.equal(isConfirmed(sil, "sil"), true);
    assert.equal(isConfirmed(sil, " SİL "), true);
    assert.equal(isConfirmed(sil, "sill"), false);
    assert.equal(isConfirmed(sil, ""), false);
    const named = confirmationRequirement({ kind: "section", itemCount: 1, sectionName: "Halloween" });
    assert.equal(isConfirmed(named, "halloween"), true);
    assert.equal(isConfirmed(named, "Halloween 2"), false);
    assert.equal(isConfirmed(confirmationRequirement({ kind: "listing", itemCount: 1 }), ""), true);
  });
});

describe("tasarim yan etkileri", () => {
  const q = (n: number) =>
    JSON.stringify([
      { type: "text_input", text: "Personalization", instructions: "", required: false, maxChars: 256, maxFiles: null, options: [] },
      { type: "dropdown", text: "Design", instructions: "", required: true, maxChars: null, maxFiles: null, options: Array.from({ length: n }, (_, i) => `Design ${i + 1}`) },
    ]);
  test("Design listesi kisalir; 1 tasarimda kalkar; degisiklik yoksa null; kullanici listesine dokunmaz", () => {
    const two = JSON.parse(adjustDesignQuestionJson(q(3), 2)!) as { text: string; options: string[] }[];
    assert.deepEqual(two[1].options, ["Design 1", "Design 2"]);
    const one = JSON.parse(adjustDesignQuestionJson(q(2), 1)!) as unknown[];
    assert.equal(one.length, 1);
    assert.equal(adjustDesignQuestionJson(q(3), 3), null);
    const custom = JSON.stringify([{ type: "dropdown", text: "Design", options: ["Red", "Blue"], required: true }]);
    assert.equal(adjustDesignQuestionJson(custom, 1), null);
    assert.equal(adjustDesignQuestionJson("[]", 2), null);
    assert.equal(adjustDesignQuestionJson("not json", 2), null);
  });
  test("addIfMissing yalnizca isteyince ekler", () => {
    const base = JSON.stringify([{ type: "text_input", text: "Personalization", options: [] }]);
    assert.equal(adjustDesignQuestionJson(base, 2), null);
    const added = JSON.parse(adjustDesignQuestionJson(base, 2, { addIfMissing: true })!) as { text: string; options: string[] }[];
    assert.deepEqual(added[1].options, ["Design 1", "Design 2"]);
  });
  test("mockup dosya adi numarasi degisir; tanimsiz ad aynen kalir", () => {
    assert.equal(renumberMockupFileName("CHR-0001 - 3 - Black - Front.jpg", 2), "CHR-0001 - 2 - Black - Front.jpg");
    assert.equal(renumberMockupFileName("garip.jpg", 2), "garip.jpg");
    assert.deepEqual([...newNumbers(["a", "b", "c"])], [["a", 1], ["b", 2], ["c", 3]]);
  });
  test("remapDesignSnapshot: yeni numara, dosya ve mockup adlari", () => {
    const s = emptySnapshot();
    addRows(s, "SkuDesign", [{ id: "d", number: 2 }]);
    addRows(s, "SkuFile", [{ id: "f", role: "back", fileName: "HAL-0001 - 2 - arka.PNG" }]);
    addRows(s, "GeneratedMockup", [{ id: "g", designNumber: 2, fileName: "HAL-0001 - 2 - Black - Front.jpg" }]);
    const r = remapDesignSnapshot(s, 5, "HAL-0001");
    assert.equal(r.rows.SkuDesign![0].number, 5);
    assert.equal(r.rows.SkuFile![0].fileName, "HAL-0001 - 5 - arka.png");
    assert.equal(r.rows.GeneratedMockup![0].fileName, "HAL-0001 - 5 - Black - Front.jpg");
    assert.equal(s.rows.SkuDesign![0].number, 2, "kaynak degismez");
  });
});

describe("Etsy taslak silme akisi", () => {
  const cand = (id: string, etsy: string) => ({ listingId: id, etsyListingId: etsy, title: `T${id}` });
  function port(states: Record<number, string | null>, opts: { failRemove?: number[]; notFoundOnRemove?: number[] } = {}) {
    const removed: number[] = [];
    const p: EtsyDraftPort = {
      getState: async (id) => {
        if (!(id in states)) throw new Error("ag hatasi");
        return states[id];
      },
      remove: async (id) => {
        if (opts.failRemove?.includes(id)) throw new Error("403");
        if (opts.notFoundOnRemove?.includes(id)) throw Object.assign(new Error("nf"), { status: 404 });
        removed.push(id);
      },
    };
    return { p, removed };
  }
  test("yalnizca draft silinir; aktif/diger durumlar ve okuma hatasi korunur", async () => {
    const { p, removed } = port({ 1: "draft", 2: "active", 3: "inactive", 4: null });
    const r = await deleteEtsyDrafts([cand("a", "1"), cand("b", "2"), cand("c", "3"), cand("d", "4"), cand("e", "5")], p, true);
    assert.deepEqual(removed, [1]);
    assert.deepEqual(r.deleted.map((d) => d.listingId), ["a", "d"], "Etsy'de zaten olmayan da silinmis sayilir");
    assert.deepEqual(r.skipped.map((d) => d.candidate.listingId), ["b", "c", "e"]);
    assert.match(r.skipped[0].reason, /status: active/);
    assert.match(r.skipped[2].reason, /Could not read/);
  });
  test("silme hatasi korur; 404 silinmis sayilir; yazma kapaliysa hic cagrilmaz; gecersiz kimlik atlanir", async () => {
    const { p, removed } = port({ 1: "draft", 2: "draft" }, { failRemove: [1], notFoundOnRemove: [2] });
    const r = await deleteEtsyDrafts([cand("a", "1"), cand("b", "2"), cand("c", "abc")], p, true);
    assert.deepEqual(r.deleted.map((d) => d.listingId), ["b"]);
    assert.equal(r.skipped.length, 2);
    assert.deepEqual(removed, []);
    const off = await deleteEtsyDrafts([cand("a", "1")], p, false);
    assert.equal(off.skipped.length, 1);
    assert.equal(off.deleted.length, 0);
  });
});

describe("model", () => {
  test("snapshot serilestirme tarihleri geri getirir; sayimlar dogru", () => {
    const s = emptySnapshot();
    const d = new Date("2026-03-04T05:06:07.000Z");
    addRows(s, "Listing", [
      { id: "l1", origin: "app", createdAt: d, etsyCreatedAt: null },
      { id: "l2", origin: "imported", createdAt: d },
    ]);
    addRows(s, "Listing", [{ id: "l1", origin: "app" }]); // ayni id tekrar eklenmez
    addPatch(s, "skuId", "sku1", ["l9", "l9", "l8"]);
    const back = parseSnapshot(serializeSnapshot(s));
    assert.ok(back.rows.Listing![0].createdAt instanceof Date);
    assert.equal((back.rows.Listing![0].createdAt as Date).toISOString(), d.toISOString());
    assert.equal(back.rows.Listing![0].etsyCreatedAt, null);
    assert.equal(back.rows.Listing!.length, 2);
    assert.deepEqual(back.patches[0].ids, ["l9", "l8"]);
    const c = countsOf(back);
    assert.deepEqual([c.listings, c.importedRemoved, c.unlinkedListings], [1, 1, 2]);
    assert.throws(() => parseSnapshot('{"version":2}'));
  });
  test("saklama suresi 30 gun; kalan gun", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const exp = expiresAtFrom(now);
    assert.equal(exp.toISOString(), "2026-01-31T00:00:00.000Z");
    assert.equal(daysLeft(exp, now), 30);
    assert.equal(daysLeft(exp, new Date("2026-02-05T00:00:00Z")), 0);
  });
});

describe("geri yukleme cakisma cozumu", () => {
  test("bolum kodu cakismasi hata; ayni kayit zaten varsa hata", () => {
    const s = emptySnapshot();
    addRows(s, "Section", [{ id: "s1", name: "A", code: "AAA" }]);
    const st = emptyRestoreState();
    st.sectionCodes.add("AAA");
    const r = resolveRestore("section", s, st, new Set());
    assert.equal(r.ok, false);
    const st2 = emptyRestoreState();
    st2.existingIds.Section = new Set(["s1"]);
    assert.equal(resolveRestore("section", s, st2, new Set()).ok, false);
  });
  test("etsyDeleted ilan gonderilmemis olur; imported etsy cakismasi hata; eksik ust kayit null'lanir", () => {
    const s = emptySnapshot();
    addRows(s, "Listing", [
      { id: "l1", origin: "app", title: "x", etsyListingId: "5", etsyCreatedAt: new Date(), syncStatus: "synced", state: "draft", skuId: "gone", profileId: null, sectionId: null },
    ]);
    addRows(s, "ListingImage", [{ id: "i1", listingId: "l1", rank: 1, etsyImageId: "e1" }]);
    const r = resolveRestore("listing", s, emptyRestoreState(), new Set(["l1"]));
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.snapshot.rows.Listing![0].etsyListingId, null);
    assert.equal(r.snapshot.rows.Listing![0].syncStatus, "local");
    assert.equal(r.snapshot.rows.Listing![0].skuId, null);
    assert.equal(r.snapshot.rows.ListingImage![0].etsyImageId, null);
    assert.match(r.warnings.join(" "), /links blank/);

    const imp = emptySnapshot();
    addRows(imp, "Listing", [{ id: "l2", origin: "imported", title: "y", etsyListingId: "7" }]);
    const st = emptyRestoreState();
    st.listingEtsyIds.add("7");
    assert.equal(resolveRestore("listing", imp, st, new Set()).ok, false);
    assert.equal(markNeverSent({ etsyListingId: "1" }).etsyListingId, null);
  });
  test("SKU + profil cifti cakismasi hata; eksik bolumde SKU hata", () => {
    const s = emptySnapshot();
    addRows(s, "Listing", [{ id: "l1", origin: "app", title: "x", skuId: "k", profileId: "p" }]);
    const st = emptyRestoreState();
    st.skuIds.add("k");
    st.profileIds.add("p");
    st.listingSkuProfileKeys.add("k:p");
    assert.equal(resolveRestore("listing", s, st, new Set()).ok, false);
    const sk = emptySnapshot();
    addRows(sk, "Sku", [{ id: "k", sectionId: "gone", code: "X-0001", number: 1 }]);
    const r = resolveRestore("sku", sk, emptyRestoreState(), new Set());
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /Restore the parent section/);
  });
});
