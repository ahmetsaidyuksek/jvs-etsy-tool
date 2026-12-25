import "./server-only-stub";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createScratchDb } from "./scratch-db";
import { PLATFORM_TABLES, SELLER_TABLES } from "../lib/backup/policy";

const migration = "20270115000000_preview_shop_roles";
const version = "2026-11-02T10:00:00.123Z";
const stale = "2026-09-01T09:01:02.000Z";
const overrides = { "sales.count": false, "activity.own": true };
const entry = (shopRecordId: string, roleId: string | null, roleVersion: string | null = version) =>
  ({ shopRecordId, roleId, roleVersion, overrides, expiresAt: null });
const sql = readFileSync(join(process.cwd(), "prisma", "migrations", migration, "migration.sql"), "utf8");

test("Preview splits role IDs across assignments and active invitations without extending or elevating access", async () => {
  const scratch = await createScratchDb({ upTo: "20270114000000_shop_teams" });
  const db = scratch.client;
  try {
    await db.executeMultiple(`
      INSERT INTO AuthWorkspace (id,name,updatedAt) VALUES ('guest','Guest',CURRENT_TIMESTAMP), ('other','Other',CURRENT_TIMESTAMP);
      INSERT INTO AuthAccount (id,email,passwordHash,updatedAt) VALUES ('member','member@example.test','test',CURRENT_TIMESTAMP);
      INSERT INTO AuthMembership (accountId,workspaceId,role) VALUES ('member','owner','member'),('member','guest','owner');
      INSERT INTO AuthSession (tokenHash,accountId,workspaceId,accountVersion,method,expiresAt)
        VALUES ('token','member','guest',1,'google','2099-01-01');
      INSERT INTO AuthWorkspaceShop(id,workspaceId,etsyShopId,updatedAt) VALUES
        ('a','owner','21',CURRENT_TIMESTAMP), ('b','owner','22',CURRENT_TIMESTAMP),
        ('c','owner','23',CURRENT_TIMESTAMP), ('d','owner','24',CURRENT_TIMESTAMP),
        ('foreign','other','25',CURRENT_TIMESTAMP);
      INSERT INTO TeamRole (id,workspaceId,name,permissions,updatedAt) VALUES
        ('shared','owner','Admin','["sales.count","activity.own"]','${version}'),
        ('invited','owner','Designer','["designs.view"]','${version}'),
        ('unused','owner','Other','["listings.view"]','${version}'),
        ('other-role','other','Admin','[]','${version}');
      INSERT INTO TeamAssignment (accountId,workspaceId,shopRecordId,roleId,overrides,expiresAt) VALUES
        ('member','owner','b','shared','{"sales.count":false}','2099-01-01'),
        ('member','owner','a','shared','{"sales.count":true}',NULL),
        ('member','owner','d',NULL,'{"activity.own":true}',NULL);
    `);
    const scopes = {
      live: JSON.stringify([entry("b", "shared"), entry("a", "shared"), entry("c", "shared"), entry("d", null, null)]),
      invite: JSON.stringify([entry("c", "invited"), entry("b", "invited")]),
      stale: JSON.stringify([entry("b", "shared", stale)]),
      expired: JSON.stringify([entry("d", "unused")]),
      revoked: JSON.stringify([entry("d", "unused")]),
      cross: JSON.stringify([entry("foreign", "unused")]),
      wrongRole: JSON.stringify([entry("c", "other-role")]),
      duplicate: JSON.stringify([entry("b", "shared"), entry("b", "shared")]),
      malformed: "{broken",
      invalid: JSON.stringify(["bad", null, entry("c", "shared")]),
    };
    for (const [id, scope] of Object.entries(scopes)) {
      await db.execute({
        sql: "INSERT INTO TeamInvitation (id,workspaceId,email,tokenHash,scope,status,expiresAt) VALUES (?,?,?,?,?,?,?)",
        args: [id, "owner", id + "@example.test", id, scope, id === "revoked" ? "revoked" : "pending",
          id === "expired" ? "2000-01-01" : "2099-01-01"],
      });
    }
    const tx = await db.transaction("write");
    try {
      await tx.executeMultiple(sql);
      await tx.commit();
    } catch (error) {
      if (!tx.closed) await tx.rollback();
      throw error;
    }
    const roles = (await db.execute("SELECT * FROM TeamRole ORDER BY id")).rows;
    const shared = roles.filter(r => r.workspaceId === "owner" && r.name === "Admin");
    assert.deepEqual(shared.map(r => r.shopRecordId).sort(), ["a", "b", "c"]);
    assert.equal(shared.find(r => r.id === "shared")?.shopRecordId, "a");
    assert.equal(roles.length, 7);
    for (const role of shared) {
      assert.equal(role.permissions, '["sales.count","activity.own"]');
      assert.equal(role.updatedAt, version);
    }
    for (const id of ["unused", "other-role"]) assert.equal(roles.find(r => r.id === id)?.shopRecordId, "");
    const bound = (shop: string, name = "Admin") => roles.find(r => r.workspaceId === "owner" && r.name === name && r.shopRecordId === shop)!.id;
    const rows = (await db.execute("SELECT * FROM TeamAssignment ORDER BY shopRecordId")).rows;
    assert.equal(rows.length, 3);
    assert.equal(rows[1].roleId, bound("b"));
    assert.equal(rows[1].overrides, '{"sales.count":false}');
    assert.equal(rows[1].expiresAt, "2099-01-01");
    assert.equal(rows[2].roleId, null);
    assert.ok(rows.every(row => row.fixedRole === null));
    const invites = (await db.execute("SELECT * FROM TeamInvitation")).rows;
    assert.equal(invites.length, Object.keys(scopes).length);
    for (const invite of invites) {
      const id = String(invite.id) as keyof typeof scopes;
      assert.equal(invite.issuedByAdminId, null);
      assert.equal(invite.tokenHash, invite.id);
      if (["live", "invite", "stale"].includes(id)) {
        const expected = JSON.parse(scopes[id]).map((item: ReturnType<typeof entry>) => ({
          ...item, roleId: item.roleId ? bound(item.shopRecordId, item.roleId === "invited" ? "Designer" : "Admin") : null,
        }));
        assert.deepEqual(JSON.parse(String(invite.scope)), expected);
      } else assert.equal(invite.scope, scopes[id]);
    }
    const auth = (await db.execute("SELECT * FROM AuthSession WHERE tokenHash='token'")).rows[0];
    assert.equal(auth.lastActiveAt, null);
    assert.equal(auth.activeShopId, null);
    assert.equal(auth.accountId, "member");
    assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length, 0);
    await db.execute("INSERT INTO TeamRole (id,workspaceId,shopRecordId,name,permissions,updatedAt) VALUES ('new','owner','d','Admin','[]',CURRENT_TIMESTAMP)");
    await assert.rejects(db.execute("INSERT INTO TeamRole (id,workspaceId,shopRecordId,name,permissions,updatedAt) VALUES ('duplicate','owner','d','Admin','[]',CURRENT_TIMESTAMP)"));
    assert.equal((await db.execute("SELECT count(*) n FROM sqlite_temp_master WHERE type='table' AND name LIKE '%role%'")).rows[0].n, 0);
  } finally { scratch.cleanup(); }
});

test("Preview runner allowlists this migration and platform team/session rows stay outside seller backups", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), "scripts", path), "utf8");
  const preview = read("preview-business-scope.mjs");
  assert.ok(preview.includes(migration));
  assert.ok(preview.includes('env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === "preview"'));
  const generic = read("turso-migrate.mjs");
  assert.ok(generic.includes(migration));
  assert.ok(generic.includes('process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "preview"'));
  for (const table of ["TeamAssignment", "TeamRole", "TeamInvitation", "AuthSession"]) {
    assert.ok(PLATFORM_TABLES.some(name => name === table));
    assert.equal(SELLER_TABLES.some(name => name === table), false);
  }
});
