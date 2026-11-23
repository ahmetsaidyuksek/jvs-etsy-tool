// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/backup/collect.test.ts
// Yedek, schema.prisma'daki HER modeli icermeli: yeni tablo eklenip yedek disinda kalirsa bu test kirilir.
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
  return [...src.matchAll(/^model\s+(\w+)\s*\{/gm)].map((m) => m[1]).sort();
}

test("yedek, schema.prisma'daki tum modelleri icerir", async () => {
  const models = schemaModels();
  assert.ok(models.length > 20, "schema.prisma modelleri okundu");
  const backup = await collectBackup(new Date("2026-11-23T04:00:00Z"));
  const missing = models.filter((m) => !(m in backup.tables));
  assert.deepEqual(missing, [], `Yedekte eksik modeller: ${missing.join(", ")}`);
  assert.deepEqual(Object.keys(backup.tables).sort(), models);
});

test("yedek, yeni dal tablolarini acikca icerir", async () => {
  const backup = await collectBackup();
  for (const name of [
    "SyncRun",
    "BlankProduct",
    "BlankStock",
    "StockMovement",
    "ProfileStockRule",
    "ListingStatSnapshot",
    "ProfileTranslation",
    "ListingTranslation",
  ]) {
    assert.ok(name in backup.tables, `${name} yedekte olmali`);
    assert.ok(backup.tables[name].fields.length > 0, `${name} alanlari yedekte olmali`);
  }
});
