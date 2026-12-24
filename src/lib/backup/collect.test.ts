// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/backup/collect.test.ts
// Every model must have an explicit seller or platform classification.
import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

let scratch: ScratchDb;
let collectBackup: typeof import("./service").collectBackup;

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  const { platformPrisma: prisma } = await import("@/lib/db");
  const { withJobScope } = await import("@/lib/business-scope");
  await prisma.authAccount.upsert({
    where: { id: "owner" }, update: {},
    create: { id: "owner", email: "owner@example.invalid", passwordHash: "fixture" },
  });
  await prisma.authMembership.upsert({
    where: { accountId_workspaceId: { accountId: "owner", workspaceId: "owner" } },
    update: { role: "owner" }, create: { accountId: "owner", workspaceId: "owner", role: "owner" },
  });
  const service = await import("./service");
  collectBackup = (now) => withJobScope("owner", null, () => service.collectBackup(now));
});

after(async () => {
  const { platformPrisma: prisma } = await import("@/lib/db");
  await prisma.$disconnect();
  await scratch.cleanup();
});

function schemaModels(): string[] {
  const src = readFileSync(join(process.cwd(), "prisma", "schema.prisma"), "utf8");
  return [...src.matchAll(/^model\s+(\w+)\s*\{/gm)].map((m) => m[1]).sort();
}

test("yedek, tum is modellerini icerir ve SaaS hesaplarini disarida tutar", async () => {
  const models = schemaModels();
  assert.ok(models.length > 20, "schema.prisma modelleri okundu");
  const backup = await collectBackup(new Date("2026-11-23T04:00:00Z"));
  const { PLATFORM_TABLES } = await import("./policy");
  assert.deepEqual([...Object.keys(backup.tables), ...PLATFORM_TABLES].sort(), models);
  assert.deepEqual(Object.keys(backup.tables).filter(name => name.startsWith("Auth")),
    ["AuthWorkspaceShopExpense", "AuthWorkspaceShopSetting"]);
  assert.ok(!backup.tables.EtsyConnection && !backup.tables.GoogleConnection);
});

test("yedek, yeni dal tablolarini acikca icerir", async () => {
  const backup = await collectBackup();
  for (const name of [
    "SyncRun",
    "ProfileTranslation",
    "ListingTranslation",
  ]) {
    assert.ok(name in backup.tables, `${name} yedekte olmali`);
    assert.ok(backup.tables[name].fields.length > 0, `${name} alanlari yedekte olmali`);
  }
});

test("backup retains scalar field types and actual rows without a management panel", async () => {
  const { platformPrisma: prisma } = await import("@/lib/db");
  await prisma.setting.create({ data: { key: "mockup_color_sort", value: "manual" } });
  await prisma.setting.create({ data: { key: "unknown", value: "never-export-this" } });
  const backup = await collectBackup();
  assert.deepEqual(backup.tables.Setting.fields, [
    { name: "workspaceId", type: "String" },
    { name: "key", type: "String" },
    { name: "value", type: "String" },
    { name: "updatedAt", type: "DateTime" },
  ]);
  const row = backup.tables.Setting.rows.find((r) => r.key === "mockup_color_sort");
  assert.ok(row);
  assert.equal(row.value, "manual");
  assert.equal(backup.omittedSettings, 1);
  assert.ok(!JSON.stringify(backup).includes("never-export-this"));
  assert.equal(typeof row.updatedAt, "string");
  assert.ok(!backup.tables.Listing.fields.some((f) => f.type === "ListingProfile"));
});

test("backup cron rejects missing authorization without touching Drive", async () => {
  const { GET } = await import("../../app/api/cron/backup/route");
  const previous = process.env.CRON_SECRET;
  try {
    process.env.CRON_SECRET = "local-test-cron-secret";
    assert.equal((await GET(new Request("http://localhost/api/cron/backup"))).status, 401);
    delete process.env.CRON_SECRET;
    assert.equal((await GET(new Request("http://localhost/api/cron/backup"))).status, 503);
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
