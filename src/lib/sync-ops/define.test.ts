// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync-ops/define.test.ts
import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { defineSyncKind } from "./define";
import { buildPlan, isSelectableItem, selectApplicable, type SyncPlanItem } from "./types";

const item = (id: string, action: SyncPlanItem["action"], extra: Partial<SyncPlanItem> = {}): SyncPlanItem => ({ id, action, label: id, ...extra });

describe("selectApplicable / apply yeniden dogrulama", () => {
  const plan = buildPlan("drive-folders", "t", [
    item("a", "create"),
    item("b", "unchanged"),
    item("c", "mark-missing", { informational: true }),
    item("d", "rename"),
    item("e", "delete"),
  ]);

  test("counts dogru, varsayilan secim unchanged/informational haric", () => {
    assert.equal(plan.counts.create, 1);
    assert.equal(plan.counts.unchanged, 1);
    assert.deepEqual(plan.items.filter(isSelectableItem).map((i) => i.id), ["a", "d", "e"]);
    assert.equal(plan.counts.delete, 1);
  });

  test("planda olmayan, unchanged ve informational kimlikler uygulanmaz (stale)", () => {
    const { items, stale } = selectApplicable(plan, ["a", "b", "c", "zzz"]);
    assert.deepEqual(items.map((i) => i.id), ["a"]);
    assert.deepEqual(stale.sort(), ["b", "c", "zzz"]);
  });

  test("defineSyncKind.apply plani yeniden hesaplar; eski kimlikler atlanir ve uyari verir", async () => {
    let calls = 0;
    const applied: string[][] = [];
    const kind = defineSyncKind({
      async plan() {
        calls++;
        // ilk hesaplamada "old" vardi, apply sirasinda artik yok
        return buildPlan("drive-folders", "t", calls === 1 ? [item("old", "create"), item("keep", "rename")] : [item("keep", "rename")]);
      },
      async applyItems(_s, items) {
        applied.push(items.map((i) => i.id));
        return { applied: items.length, failed: [], warnings: [] };
      },
    });
    await kind.plan();
    const res = await kind.apply(undefined, ["old", "keep"]);
    assert.equal(calls, 2);
    assert.deepEqual(applied, [["keep"]]);
    assert.equal(res.applied, 1);
    assert.equal(res.warnings.length, 1);
  });

  test("hic gecerli oge yoksa applyItems cagrilmaz", async () => {
    let called = false;
    const kind = defineSyncKind({
      plan: async () => buildPlan("drive-folders", "t", [item("x", "unchanged")]),
      applyItems: async () => {
        called = true;
        return { applied: 0, failed: [], warnings: [] };
      },
    });
    const res = await kind.apply(undefined, ["x"]);
    assert.equal(called, false);
    assert.equal(res.applied, 0);
  });
});
