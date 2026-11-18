// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync-ops/all.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ALL_SYNC_ORDER, applyAll, planAll } from "./all";
import { buildPlan, type SyncKind } from "./types";

describe("Hepsini senkron et", () => {
  test("bir planlayici hata verse de digerleri planlanir; hata o tur icin raporlanir", async () => {
    const seen: SyncKind[] = [];
    const res = await planAll(async (k) => {
      seen.push(k);
      if (k === "designs") throw new Error("Drive yok");
      return buildPlan(k, k, []);
    });
    assert.deepEqual(seen, [...ALL_SYNC_ORDER]);
    const bad = res.outcomes.find((o) => o.kind === "designs")!;
    assert.equal(bad.plan, null);
    assert.equal(bad.error, "Drive yok");
    assert.equal(res.outcomes.filter((o) => o.plan).length, ALL_SYNC_ORDER.length - 1);
  });

  test("uygulama sirasi guvenli: bolumler, klasorler, dosyalar, Etsy referanslari (istemci sirasi onemsiz)", async () => {
    const order: string[] = [];
    const res = await applyAll(
      async (k, ids) => {
        order.push(k);
        if (k === "profile-media") throw new Error("patladi");
        return { applied: ids.length, failed: [], warnings: [] };
      },
      [
        { kind: "etsy-refs", ids: ["1"] },
        { kind: "designs", ids: ["2", "3"] },
        { kind: "profile-media", ids: ["4"] },
        { kind: "drive-folders", ids: ["5"] },
        { kind: "sections-etsy", ids: ["6"] },
        { kind: "generated-mockups", ids: [] },
      ],
    );
    assert.deepEqual(order, ["sections-etsy", "drive-folders", "profile-media", "designs", "etsy-refs"]);
    assert.equal(res.applied, 1 + 1 + 2 + 1);
    assert.equal(res.failed, 1); // patlayan turun secimi basarisiz sayilir, digerleri engellenmez
    assert.equal(res.outcomes.find((o) => o.kind === "profile-media")?.error, "patladi");
  });
});
