// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/backup/collect.test.ts
// Yedek, schema.prisma'daki HER is modeli icermeli: yeni tablo eklenip yedek disinda kalirsa bu test kirilir.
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
  ({ collectBackup } = await import("./service"));
});

after(async () => {
  await scratch.cleanup();
});

function schemaModels(): string[] {
  const src = readFileSync(join(process.cwd(), "prisma", "schema.prisma"), "utf8");
  return [...src.matchAll(/^model\s+(\w+)\s*\{/gm)].map((m) => m[1]).filter(name => !name.startsWith("Auth")).sort();
}

test("yedek, tum is modellerini icerir ve SaaS hesaplarini disarida tutar", async () => {
  const models = schemaModels();
  assert.ok(models.length > 20, "schema.prisma modelleri okundu");
  const backup = await collectBackup(new Date("2026-11-23T04:00:00Z"));
  const missing = models.filter((m) => !(m in backup.tables));
  assert.deepEqual(missing, [], `Yedekte eksik modeller: ${missing.join(", ")}`);
  assert.deepEqual(Object.keys(backup.tables).sort(), models);
  assert.ok(!Object.keys(backup.tables).some(name=>name.startsWith("Auth")));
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
  const { prisma } = await import("@/lib/db");
  await prisma.setting.create({ data: { key: "backup-test", value: "fixture" } });
  const backup = await collectBackup();
  assert.deepEqual(backup.tables.Setting.fields, [
    { name: "key", type: "String" },
    { name: "value", type: "String" },
    { name: "updatedAt", type: "DateTime" },
  ]);
  const row = backup.tables.Setting.rows.find((r) => r.key === "backup-test");
  assert.ok(row);
  assert.equal(row.value, "fixture");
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
