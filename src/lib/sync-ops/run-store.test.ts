// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/sync-ops/run-store.test.ts
// Gecici SQLite veritabani (gercek dev.db / Turso'ya dokunulmaz).
import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope, businessBeforeEach as beforeEach } from "../../test-support/business-test";
import assert from "node:assert/strict";
import { after, before, describe } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import { buildPlan } from "./types";

let scratch: ScratchDb;
let prisma: typeof import("@/lib/db").prisma;
let store: typeof import("./run-store");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma } = await import("@/lib/db"));
  store = await import("./run-store");
});

after(async () => {
  await prisma.$disconnect();
  scratch.cleanup();
});

beforeEach(async () => {
  await scratch.client.execute('DELETE FROM "SyncRun"');
});

describe("SyncRun deposu", () => {
  test("plan kaydi: sayilar ozetlenir, en yeni kayit okunur, bekleyenler gelen kutusuna yansir", async () => {
    const t0 = new Date("2026-11-20T00:00:00Z");
    await store.recordPlanRun("drive-folders", t0, buildPlan("drive-folders", "t", [{ id: "a", action: "create", label: "a" }, { id: "b", action: "unchanged", label: "b" }]));
    const latest = await store.getLatestRuns();
    const r = latest.get("drive-folders");
    assert.equal(r?.status, "issues");
    assert.equal(r?.phase, "check");
    assert.equal(r?.trigger, "manual");
    assert.equal(r?.summary.pending, 1);
    assert.ok(r?.finishedAt);
    assert.deepEqual(await store.getSyncIssues(), { issues: [{ kind: "drive-folders", pending: 1 }], errors: [], totalPending: 1 });
  });

  test("uygulama kaydi eski kontrolun yerini alir; basarili uygulama sorunu kapatir", async () => {
    await store.recordPlanRun("designs", new Date("2026-11-20T00:00:00Z"), buildPlan("designs", "t", [{ id: "a", action: "update", label: "a" }]));
    await store.recordApplyRun("designs", new Date("2026-11-21T00:00:00Z"), { applied: 1, failed: [], warnings: [] });
    const r = (await store.getLatestRuns()).get("designs");
    assert.equal(r?.phase, "apply");
    assert.equal(r?.status, "ok");
    assert.equal((await store.getSyncIssues()).totalPending, 0);
  });

  test("hata kaydi ayri listelenir; gece (cron) kaydi trigger ile saklanir", async () => {
    await store.recordPlanError("etsy-refs", new Date(), "Etsy bagli degil");
    await store.writeSyncRun({ kind: "profile-media", phase: "check", trigger: "cron", status: "ok", summary: { pending: 0, counts: {}, warnings: 0 }, startedAt: new Date() });
    const issues = await store.getSyncIssues();
    assert.deepEqual(issues.errors, ["etsy-refs"]);
    assert.equal((await store.getLatestRuns()).get("profile-media")?.trigger, "cron");
  });

  test("eski kayitlar temizlenir", async () => {
    const now = new Date("2026-11-23T00:00:00Z");
    await store.writeSyncRun({ kind: "designs", phase: "check", trigger: "cron", status: "ok", summary: { pending: 0, counts: {}, warnings: 0 }, startedAt: new Date("2026-06-01T00:00:00Z") });
    await store.writeSyncRun({ kind: "designs", phase: "check", trigger: "cron", status: "ok", summary: { pending: 0, counts: {}, warnings: 0 }, startedAt: new Date("2026-11-22T00:00:00Z") });
    assert.equal(await store.purgeOldSyncRuns(now), 1);
    assert.equal(await prisma.syncRun.count(), 1);
  });
});
