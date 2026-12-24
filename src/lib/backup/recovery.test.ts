import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { createScratchDb } from "../../test-support/scratch-db";
import { encryptBackup } from "./crypto";
import type { BackupFile } from "./format";

test("owner recovery is scoped, encrypted, atomic, and preserves archived shop history", async () => {
  assert.notEqual(process.env.VERCEL_ENV, "production");
  const scratch = await createScratchDb();
  const secret = "isolated-recovery-fixture".repeat(2);
  const seal = (data: BackupFile) => encryptBackup(gzipSync(JSON.stringify(data)), secret);
  process.env.DATABASE_URL = scratch.url;
  process.env.SESSION_SECRET = secret;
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
  const snapshot = await import("./snapshot");
  const recovery = await import("./recovery");
  const collectBackup = (now: Date) => withJobScope("owner", null, () => snapshot.collectBackup(now));
  const restoreEmptySellerBackup = (file: Uint8Array) => withJobScope("owner", null, () => recovery.restoreEmptySellerBackup(file));
  try {
    const now = new Date("2026-12-24T00:00:00Z");
    await prisma.authWorkspace.create({ data: { id: "other", name: "Other" } });
    await prisma.authWorkspaceShop.createMany({ data: [
      { workspaceId: "owner", id: "a", etsyShopId: "10", archivedAt: now },
      { workspaceId: "owner", id: "b", etsyShopId: "11" },
      { workspaceId: "other", id: "c", etsyShopId: "12" },
    ] });
    await prisma.authWorkspaceShopSetting.create({ data: {
      workspaceId: "other", shopRecordId: "c", key: "fee_listing_cents", value: "foreign-setting",
    } });
    const tokens = { accessToken: "private-access", refreshToken: "private-refresh", expiresAt: now, scopes: "" };
    await prisma.authWorkspaceShopCredential.create({ data: { ...tokens, shopRecordId: "b" } });
    await prisma.googleConnection.create({ data: tokens });
    const data = await collectBackup(now);
    assert.deepEqual(data.scope.shops.map(s => s.id), ["a", "b"]);
    assert.doesNotMatch(JSON.stringify(data), /private-access|private-refresh|foreign-setting/);
    assert.equal(data.tables.AuthWorkspaceShopSetting.rows.length, 0);

    const timestamp = now.toISOString();
    data.tables.CatalogCategory.rows.push({ workspaceId: "owner", id: "cat", name: "Apparel", taxonomyId: null, sortOrder: 0, createdAt: timestamp });
    data.tables.AuthWorkspaceShopExpense.rows.push({
      workspaceId: "owner", shopRecordId: "a", currency: "USD", from: "2026-12-01", to: "2026-12-24",
      etsyFees: "9007199254740993", production: "2", shipping: "0", ads: "0", other: "0", updatedAt: timestamp,
    });
    data.tables.AuthWorkspaceShopSetting.rows.push({
      workspaceId: "owner", shopRecordId: "b", key: "fee_listing_cents", value: "25", updatedAt: timestamp,
    });
    const valid = seal(data);
    const damaged = Buffer.from(valid);
    damaged[damaged.length - 1] ^= 1;
    await assert.rejects(restoreEmptySellerBackup(damaged), /Decryption failed/);
    await assert.rejects(restoreEmptySellerBackup(seal({ ...data, version: 1 })), /Unsupported/);
    const altered = structuredClone(data);
    altered.scope.shops[0].etsyShopId = "12";
    await assert.rejects(restoreEmptySellerBackup(seal(altered)), /mismatch/);
    const injected = structuredClone(data);
    injected.tables.AuthAccount = { rows: [], fields: [] };
    await assert.rejects(restoreEmptySellerBackup(seal(injected)), /Unsupported/);
    const crossShop = structuredClone(data);
    crossShop.tables.AuthWorkspaceShopSetting.rows[0].shopRecordId = "c";
    await assert.rejects(restoreEmptySellerBackup(seal(crossShop)), /ownership/);
    assert.equal(await prisma.catalogCategory.count(), 0);
    assert.equal(await prisma.authWorkspaceShopExpense.count(), 0);

    assert.deepEqual(await restoreEmptySellerBackup(valid), { restored: 3 });
    const after = await collectBackup(now);
    assert.deepEqual(after.tables, data.tables);
    assert.equal(await prisma.authWorkspaceShopCredential.count(), 1);
    assert.equal(await prisma.authWorkspaceShopSetting.count({ where: { workspaceId: "other" } }), 1);
    await assert.rejects(restoreEmptySellerBackup(valid), /not empty/);
  } finally {
    await prisma.$disconnect();
    scratch.cleanup();
  }
});
