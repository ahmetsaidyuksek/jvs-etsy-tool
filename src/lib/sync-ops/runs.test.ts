// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync-ops/runs.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  collectSyncIssues,
  errorSummary,
  latestPerKind,
  parseSummary,
  skippedSummary,
  statusOfPlanSummary,
  statusOfResultSummary,
  summarizePlan,
  summarizeResult,
  type RunLike,
} from "./runs";
import { buildPlan, type SyncPlanItem } from "./types";

const item = (id: string, action: SyncPlanItem["action"], extra: Partial<SyncPlanItem> = {}): SyncPlanItem => ({ id, action, label: id, ...extra });

describe("summarizePlan", () => {
  test("unchanged sayilmaz; bilgi amacli (mark-missing) bekleyen sayilir", () => {
    const plan = buildPlan("drive-folders", "t", [item("a", "create"), item("b", "unchanged"), item("c", "mark-missing", { informational: true }), item("d", "rename"), item("e", "rename")], ["w1"]);
    const s = summarizePlan(plan);
    assert.equal(s.pending, 4);
    assert.deepEqual(s.counts, { create: 1, rename: 2, "mark-missing": 1 });
    assert.equal(s.warnings, 1);
    assert.equal(statusOfPlanSummary(s), "issues");
  });

  test("tamamen unchanged = ok", () => {
    const s = summarizePlan(buildPlan("designs", "t", [item("a", "unchanged")]));
    assert.equal(s.pending, 0);
    assert.deepEqual(s.counts, {});
    assert.equal(statusOfPlanSummary(s), "ok");
  });
});

describe("summarizeResult", () => {
  test("basarisizlar bekleyen sayilir ve durumu issues yapar", () => {
    const s = summarizeResult({ applied: 3, failed: [{ label: "x", error: "e" }], warnings: ["w", "w2"] });
    assert.deepEqual(s, { pending: 1, counts: {}, warnings: 2, applied: 3, failed: 1 });
    assert.equal(statusOfResultSummary(s), "issues");
    assert.equal(statusOfResultSummary(summarizeResult({ applied: 2, failed: [], warnings: [] })), "ok");
  });
});

describe("parseSummary", () => {
  test("gecerli JSON gidis-donus; bozuk/eksik veri guvenli varsayilana duser", () => {
    const s = summarizePlan(buildPlan("designs", "t", [item("a", "delete"), item("b", "update")]));
    assert.deepEqual(parseSummary(JSON.stringify(s)), s);
    assert.deepEqual(parseSummary("{bozuk"), { pending: 0, counts: {}, warnings: 0 });
    assert.deepEqual(parseSummary(null), { pending: 0, counts: {}, warnings: 0 });
    assert.deepEqual(parseSummary(JSON.stringify({ pending: -4, counts: { create: "x", bilinmeyen: 3 }, skipped: "xx" })), { pending: 0, counts: {}, warnings: 0 });
  });

  test("hata ve atlama ozetleri korunur", () => {
    assert.equal(parseSummary(JSON.stringify(errorSummary("x".repeat(500)))).error?.length, 200);
    assert.equal(parseSummary(JSON.stringify(skippedSummary("drive-not-connected"))).skipped, "drive-not-connected");
  });
});

const run = (kind: string, startedAt: string, status: string, pending: number, phase = "check"): RunLike => ({
  kind,
  phase,
  status,
  startedAt: new Date(startedAt),
  summary: { pending, counts: {}, warnings: 0 },
});

describe("latestPerKind / collectSyncIssues", () => {
  test("her turun en yeni kaydi secilir", () => {
    const m = latestPerKind([run("a", "2026-11-01T00:00:00Z", "issues", 5), run("a", "2026-11-03T00:00:00Z", "ok", 0), run("b", "2026-11-02T00:00:00Z", "issues", 2)]);
    assert.equal(m.get("a")?.status, "ok");
    assert.equal(m.get("b")?.summary.pending, 2);
  });

  test("eski sorunlar yeni temiz kayitla kapanir; hata ayri; atlananlar sorun degil", () => {
    const r = collectSyncIssues(
      [
        run("a", "2026-11-01T00:00:00Z", "issues", 5),
        run("a", "2026-11-03T00:00:00Z", "ok", 0),
        run("b", "2026-11-02T00:00:00Z", "issues", 2),
        run("c", "2026-11-02T00:00:00Z", "error", 0),
        run("d", "2026-11-02T00:00:00Z", "skipped", 0),
        run("e", "2026-11-04T00:00:00Z", "issues", 3, "apply"),
      ],
      ["a", "b", "c", "d", "e", "f"],
    );
    assert.deepEqual(r.issues.map((i) => [i.kind, i.pending]), [["b", 2], ["e", 3]]);
    assert.deepEqual(r.errors, ["c"]);
    assert.equal(r.totalPending, 5);
  });

  test("kayit yoksa sorun yok", () => {
    assert.deepEqual(collectSyncIssues([], ["a"]), { issues: [], errors: [], totalPending: 0 });
  });
});
