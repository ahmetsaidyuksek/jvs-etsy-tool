// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync-ops/kinds/files-plan.test.ts
import "../../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defineSyncKind } from "../define";
import { affectedListingWarnings, opsOf, planTrackedFiles, type RemoteFileState, type TrackedFile } from "./files-plan";

const f = (over: Partial<TrackedFile>): TrackedFile => ({ dbId: "a", label: "A", driveFileId: "D1", status: "uploaded", ...over });
const plan = (files: TrackedFile[], remote: Record<string, RemoteFileState>, extra?: string[]) =>
  planTrackedFiles({ kind: "designs", title: "t", files, remote, extraWarnings: extra });

describe("izlenen dosya plani", () => {
  test("404 ve cop -> mark-missing (secilebilir); tamam -> unchanged", () => {
    const p = plan(
      [f({ dbId: "a", driveFileId: "D1" }), f({ dbId: "b", driveFileId: "D2" }), f({ dbId: "c", driveFileId: "D3" })],
      { D1: "missing", D2: { name: "x", trashed: true }, D3: { name: "x", trashed: false } },
    );
    assert.deepEqual(p.items.map((i) => [i.id, i.action]), [["a:missing", "mark-missing"], ["b:missing", "mark-missing"], ["c:ok", "unchanged"]]);
    assert.ok(!p.items[0].informational);
    assert.equal(p.warnings.length, 1);
    assert.deepEqual([...opsOf(p.items[0].payload)], ["missing"]);
  });

  test("zaten eksik isaretli ve hala yok -> yalnizca bilgi", () => {
    const p = plan([f({ status: "failed" })], { D1: "missing" });
    assert.equal(p.items[0].informational, true);
    assert.equal(p.warnings.length, 0);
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

  test("etkilenen taslak ilan uyarilari ilan basina toplanir", () => {
    const w = affectedListingWarnings(["D1", "D2"], [
      { driveFileId: "D1", listingId: "L1", listingTitle: "Hoodie" },
      { driveFileId: "D2", listingId: "L1", listingTitle: "Hoodie" },
      { driveFileId: "D9", listingId: "L2", listingTitle: "Diger" },
    ]);
    assert.deepEqual(w, [`Taslak "Hoodie" ilanının 2 görseli Drive'da yok.`]);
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
