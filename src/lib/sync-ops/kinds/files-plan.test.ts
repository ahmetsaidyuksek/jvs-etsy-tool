// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync-ops/kinds/files-plan.test.ts
import "../../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defineSyncKind } from "../define";
import { isSelectableItem } from "../types";
import { affectedListingWarnings, opsOf, planTrackedFiles, type RemoteFileState, type TrackedFile } from "./files-plan";

const f = (over: Partial<TrackedFile>): TrackedFile => ({ dbId: "a", label: "A", driveFileId: "D1", status: "uploaded", ...over });
const plan = (files: TrackedFile[], remote: Record<string, RemoteFileState>, extra?: string[]) =>
  planTrackedFiles({ kind: "designs", title: "t", files, remote, extraWarnings: extra });

describe("izlenen dosya plani", () => {
  test("404 ve cop -> delete (secilebilir, onceden secili); tamam -> unchanged", () => {
    const p = plan(
      [f({ dbId: "a", driveFileId: "D1" }), f({ dbId: "b", driveFileId: "D2" }), f({ dbId: "c", driveFileId: "D3" })],
      { D1: "missing", D2: { name: "x", trashed: true }, D3: { name: "x", trashed: false } },
    );
    assert.deepEqual(p.items.map((i) => [i.id, i.action]), [["a:delete", "delete"], ["b:delete", "delete"], ["c:ok", "unchanged"]]);
    assert.ok(p.items.slice(0, 2).every((i) => isSelectableItem(i)));
    assert.equal(p.counts.delete, 2);
    assert.equal(p.warnings.length, 1);
    assert.doesNotMatch(p.warnings[0], /Kayıtlar silinmez/);
    assert.deepEqual([...opsOf(p.items[0].payload)], ["delete"]);
  });

  test("daha once failed/trashed isaretli ve hala yok -> yine delete (secilebilir)", () => {
    for (const status of ["failed", "trashed"]) {
      const p = plan([f({ status })], { D1: "missing" });
      assert.equal(p.items[0].action, "delete");
      assert.ok(isSelectableItem(p.items[0]));
      assert.match(p.items[0].detail ?? "", /daha önce eksik/);
    }
  });

  test("deleteNote ayrintiya yazilir", () => {
    const p = plan([f({ deleteNote: "tum tasarim silinir." })], { D1: "missing" });
    assert.match(p.items[0].detail ?? "", /tum tasarim silinir/);
  });

  test("ad farki -> rename; yanlis klasor -> update(move); ikisi -> tek oge, iki islem", () => {
    const p = plan(
      [
        f({ dbId: "r", driveFileId: "R", expectedName: "CHR-0001 - 1.png" }),
        f({ dbId: "m", driveFileId: "M", expectedParentId: "FOLDER" }),
        f({ dbId: "x", driveFileId: "X", expectedName: "n.png", expectedParentId: "FOLDER" }),
        f({ dbId: "k", driveFileId: "K", expectedName: "n.png", expectedParentId: "FOLDER" }),
      ],
      {
        R: { name: "CHR-0001_front.png", trashed: false },
        M: { name: "z", trashed: false, parents: ["OTHER"] },
        X: { name: "old.png", trashed: false, parents: ["OTHER"] },
        K: { name: "n.png", trashed: false, parents: ["FOLDER"] },
      },
    );
    const by = Object.fromEntries(p.items.map((i) => [i.payload?.dbId ?? i.id.split(":")[0], i]));
    assert.equal(by.r.action, "rename");
    assert.equal(by.m.action, "update");
    assert.deepEqual([...opsOf(by.m.payload)], ["move"]);
    assert.equal(by.x.action, "rename");
    assert.deepEqual([...opsOf(by.x.payload)].sort(), ["move", "rename"]);
    assert.equal(p.items.find((i) => i.id === "k:ok")?.action, "unchanged");
  });

  test("klasor beklentisi yoksa/ebeveyn bilinmiyorsa klasor denetlenmez", () => {
    const p = plan(
      [f({ dbId: "a", driveFileId: "A", expectedParentId: null }), f({ dbId: "b", driveFileId: "B", expectedParentId: "F" })],
      { A: { name: "n", trashed: false, parents: ["X"] }, B: { name: "n", trashed: false } },
    );
    assert.deepEqual(p.items.map((i) => i.action), ["unchanged", "unchanged"]);
  });

  test("failed + Drive'da var -> restore (update)", () => {
    const p = plan([f({ status: "failed" })], { D1: { name: "n", trashed: false } });
    assert.equal(p.items[0].action, "update");
    assert.deepEqual([...opsOf(p.items[0].payload)], ["restore"]);
  });

  test("denetlenemeyen dosya degistirilmez (informational)", () => {
    const p = plan([f({}), f({ dbId: "b", driveFileId: "D2" })], { D1: { error: "429" } });
    assert.ok(p.items.every((i) => i.informational));
  });

  test("etkilenen ilan uyarilari ilan basina toplanir", () => {
    const w = affectedListingWarnings(["D1", "D2"], [
      { driveFileId: "D1", listingId: "L1", listingTitle: "Hoodie" },
      { driveFileId: "D2", listingId: "L1", listingTitle: "Hoodie" },
      { driveFileId: "D9", listingId: "L2", listingTitle: "Diger" },
    ]);
    assert.equal(w.length, 1);
    assert.match(w[0], /"Hoodie".*2 görseli de ilandan çıkarılır/);
  });

  test("imported ilanin gorseli degistirilmez uyarisi", () => {
    const w = affectedListingWarnings(["D1"], [{ driveFileId: "D1", listingId: "L1", listingTitle: "Eski", origin: "imported" }]);
    assert.match(w[0], /değiştirilmez/);
  });
});

describe("apply yeniden dogrulama (dosya turleri)", () => {
  test("planda artik olmayan oge uygulanmaz; yalnizca taze plandaki payload kullanilir", async () => {
    let applied: string[] = [];
    let state: Record<string, RemoteFileState> = { D1: "missing" };
    const kind = defineSyncKind({
      plan: async () => plan([f({ dbId: "a", driveFileId: "D1" })], state),
      applyItems: async (_s, items) => {
        applied = items.map((i) => i.payload?.dbId ?? "");
        return { applied: items.length, failed: [], warnings: [] };
      },
    });
    const first = await kind.plan();
    state = { D1: { name: "n", trashed: false } }; // dosya geri geldi
    const run = kind.apply;
    const res = await run(undefined, first.items.map((i) => i.id));
    assert.equal(res.applied, 0);
    assert.deepEqual(applied, []);
    assert.match(res.warnings[0], /atlandı/);
  });
});
