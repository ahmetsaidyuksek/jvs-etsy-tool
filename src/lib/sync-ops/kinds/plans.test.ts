// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync-ops/kinds/plans.test.ts
// Saf planlama testleri: gercek Etsy/Drive/DB yok.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { planDriveFolders, type DriveFolderEntry } from "./drive-folders-plan";
import { planEtsyRefs } from "./etsy-refs-plan";
import { statusOfPlanSummary, summarizePlan } from "../runs";
import { planSectionsEtsy } from "./sections-etsy-plan";

const ids = (p: { items: { id: string; action: string }[] }, action: string) => p.items.filter((i) => i.action === action).map((i) => i.id);

describe("sections-etsy plan", () => {
  const remote = [
    { id: "1", title: "Hoodies" },
    { id: "2", title: "Mugs" },
    { id: "3", title: "Stickers" },
  ];

  test("shop refresh imports a complete snapshot without linking or creating design folders", () => {
    const first = planSectionsEtsy({ shopRecordId: "a", remote, local: null });
    assert.deepEqual(first.items.filter(i => !i.informational).map(i => i.id), ["refresh:a"]);
    assert.deepEqual(ids(first, "link"), []);
    assert.deepEqual(ids(first, "create"), []);
    const repeat = planSectionsEtsy({ shopRecordId: "a", remote, local: remote });
    assert.equal(repeat.items.every(i => i.informational), true);
    const empty = planSectionsEtsy({ shopRecordId: "b", remote: [], local: remote });
    assert.deepEqual(ids(empty, "update"), ["refresh:b"]);
    assert.equal(ids(empty, "mark-missing").length, 3);
  });
});

describe("drive-folders plan", () => {
  const e = (over: Partial<DriveFolderEntry>): DriveFolderEntry => ({
    kind: "section",
    dbId: "s1",
    label: "Bolum",
    folderId: "F1",
    expectedName: "Bolum",
    required: true,
    ...over,
  });

  test("eksik/cop -> recreate, ad farki -> rename, tamam -> unchanged, klasorsuz bolum -> create", () => {
    const plan = planDriveFolders({
      entries: [
        e({ dbId: "a", folderId: "FA" }),
        e({ dbId: "b", folderId: "FB" }),
        e({ dbId: "c", folderId: "FC", expectedName: "Yeni Ad" }),
        e({ dbId: "d", folderId: "FD" }),
        e({ dbId: "e", folderId: null }),
        e({ kind: "sku", dbId: "k", folderId: null, required: false }),
      ],
      remote: {
        FA: "missing",
        FB: { name: "Bolum", trashed: true },
        FC: { name: "Eski", trashed: false },
        FD: { name: "Bolum", trashed: false },
      },
    });
    assert.deepEqual(ids(plan, "recreate"), ["section:a:recreate", "section:b:recreate"]);
    assert.deepEqual(ids(plan, "rename"), ["section:c:rename"]);
    assert.deepEqual(ids(plan, "unchanged"), ["section:d:ok"]);
    assert.deepEqual(ids(plan, "create"), ["section:e:create"]);
    assert.equal(plan.items.length, 5, "klasorsuz SKU listelenmez");
    assert.equal(plan.warnings.length, 1);
  });

  test("kok klasor adi farki yeniden adlandirilmaz; denetlenemeyen klasor degistirilmez", () => {
    const plan = planDriveFolders({
      entries: [{ kind: "root", dbId: "root", label: "Kok", folderId: "R", expectedName: "Etsy", required: true }, e({ dbId: "x", folderId: "X" })],
      remote: { R: { name: "Baska", trashed: false }, X: { error: "403" } },
    });
    assert.deepEqual(ids(plan, "unchanged"), ["root:root:ok"]);
    const chk = plan.items.find((i) => i.id === "section:x:check");
    assert.equal(chk?.action, "mark-missing");
    assert.equal(chk?.informational, true);
  });
});

describe("etsy-refs plan", () => {
  test("eksik kimlik yoksa bekleyen is yok (gece kontrolu her gun senkron istemez)", () => {
    const plan = planEtsyRefs({ shipping: ["10"], returns: ["20"], readiness: ["30"], profiles: [{ name: "P1", shippingProfileId: "10", returnPolicyId: "20", readinessStateId: "30" }], listings: [], defaults: { shippingProfileId: "10", returnPolicyId: "20", readinessStateId: "30" } });
    assert.equal(summarizePlan(plan).pending, 0);
    assert.equal(statusOfPlanSummary(summarizePlan(plan)), "ok");
  });
  test("Etsy de olmayan kimliklere basvuranlar mark-missing (informational) olarak raporlanir", () => {
    const plan = planEtsyRefs({
      shipping: ["10"],
      returns: ["20"],
      readiness: null,
      profiles: [{ name: "P1", shippingProfileId: "11", returnPolicyId: "20", readinessStateId: "77" }],
      listings: [{ shippingProfileId: "11", returnPolicyId: null, readinessStateId: null }],
      defaults: { shippingProfileId: "10", returnPolicyId: "21", readinessStateId: null },
    });
    assert.equal(plan.items[0].id, "refresh");
    assert.equal(plan.items[0].action, "unchanged");
    const miss = plan.items.filter((i) => i.action === "mark-missing");
    assert.deepEqual(miss.map((i) => i.id).sort(), ["missing:return:21", "missing:shipping:11"]); // readiness okunamadi: denetlenmez
    assert.ok(miss.every((i) => i.informational));
  });
});
