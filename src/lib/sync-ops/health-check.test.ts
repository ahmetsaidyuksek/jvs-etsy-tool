// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync-ops/health-check.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ALL_SYNC_ORDER } from "./all";
import { runHealthCheck, type HealthDeps } from "./health-check";
import type { SyncRunStatus, SyncRunSummary } from "./runs";
import { buildPlan, type SyncKind } from "./types";

type Saved = { kind: SyncKind; status: SyncRunStatus; summary: SyncRunSummary };

function setup(over: Partial<HealthDeps> & { plans?: Partial<Record<SyncKind, "ok" | "issues" | "throw">> } = {}) {
  const saved: Saved[] = [];
  const planned: SyncKind[] = [];
  let clock = 1_000;
  const deps: HealthDeps = {
    plan: async (kind) => {
      planned.push(kind);
      const mode = over.plans?.[kind] ?? "ok";
      if (mode === "throw") throw new Error("Etsy hatasi");
      return buildPlan(kind, "t", mode === "issues" ? [{ id: "1", action: "update", label: "x" }, { id: "2", action: "unchanged", label: "y" }] : [{ id: "2", action: "unchanged", label: "y" }]);
    },
    save: async (r) => void saved.push({ kind: r.kind, status: r.status, summary: r.summary }),
    etsyConnected: over.etsyConnected ?? (async () => true),
    driveConnected: over.driveConnected ?? (async () => true),
    now: over.now ?? (() => (clock += 1)),
  };
  return { deps, saved, planned };
}

describe("runHealthCheck", () => {
  test("her tur planlanir ve kaydedilir; yalnizca plan fonksiyonu cagrilir (uygulama yok)", async () => {
    const { deps, saved, planned } = setup({ plans: { designs: "issues" } });
    const res = await runHealthCheck(deps);
    assert.deepEqual(planned, [...ALL_SYNC_ORDER]);
    assert.equal(saved.length, ALL_SYNC_ORDER.length);
    assert.equal(saved.find((s) => s.kind === "designs")?.status, "issues");
    assert.equal(saved.find((s) => s.kind === "designs")?.summary.pending, 1);
    assert.equal(saved.find((s) => s.kind === "drive-folders")?.status, "ok");
    assert.deepEqual(res, { checked: ALL_SYNC_ORDER.length, issues: 1, errors: 0, skipped: 0, pending: 1 });
  });

  test("bir turun hatasi digerlerini durdurmaz ve hata olarak kaydedilir", async () => {
    const { deps, saved } = setup({ plans: { "etsy-refs": "throw" } });
    const res = await runHealthCheck(deps);
    assert.equal(saved.find((s) => s.kind === "etsy-refs")?.status, "error");
    assert.equal(saved.find((s) => s.kind === "etsy-refs")?.summary.error, "Etsy hatasi");
    assert.equal(res.errors, 1);
    assert.equal(res.checked, ALL_SYNC_ORDER.length - 1);
  });

  test("Etsy bagli degilse Etsy turleri, Drive bagli degilse Drive turleri atlanir (planlanmaz)", async () => {
    const a = setup({ etsyConnected: async () => false });
    await runHealthCheck(a.deps);
    assert.ok(!a.planned.includes("sections-etsy") && !a.planned.includes("etsy-refs"));
    assert.equal(a.saved.find((s) => s.kind === "sections-etsy")?.summary.skipped, "etsy-not-connected");
    assert.ok(a.planned.includes("designs"));

    const b = setup({ driveConnected: async () => false });
    await runHealthCheck(b.deps);
    assert.deepEqual(b.planned.sort(), ["etsy-refs", "sections-etsy"]);
    assert.equal(b.saved.find((s) => s.kind === "designs")?.status, "skipped");
  });

  test("baglanti kontrolu hata verirse bagli degil sayilir, cokmez", async () => {
    const { deps, saved } = setup({ driveConnected: async () => Promise.reject(new Error("db")) });
    const res = await runHealthCheck(deps);
    assert.equal(saved.find((s) => s.kind === "designs")?.summary.skipped, "drive-not-connected");
    assert.equal(res.errors, 0);
  });

  test("sure butcesi asilinca kalan turler time-budget ile atlanir", async () => {
    let t = 0;
    const { deps, saved } = setup({ now: () => (t += 10_000) });
    const res = await runHealthCheck(deps, { budgetMs: 25_000 });
    assert.ok(saved.some((s) => s.summary.skipped === "time-budget"));
    assert.ok(res.skipped > 0 && res.checked > 0);
  });

  test("kayit hatasi kontrolu bozmaz", async () => {
    const { deps } = setup();
    deps.save = async () => Promise.reject(new Error("yazilamadi"));
    const res = await runHealthCheck(deps);
    assert.equal(res.checked, ALL_SYNC_ORDER.length);
  });
});
