import "../test-support/server-only-stub";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createScratchDb, type ScratchDb } from "../test-support/scratch-db";
import type { ShopGroupChange } from "./shop-group-editor";

let scratch: ScratchDb;
const previous = { ...process.env };

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  process.env.SESSION_SECRET = "group-test-secret".repeat(3);
  process.env.VERCEL_ENV = "development";
  delete process.env.AUTH_MFA_REQUIRED;
});

after(async () => {
  await (await import("./db")).platformPrisma.$disconnect();
  scratch.cleanup();
  for (const key of ["DATABASE_URL", "SESSION_SECRET", "AUTH_MFA_REQUIRED", "VERCEL_ENV"]) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

test("groups are workspace-owned, overlap, preserve selected sharing and reject stale membership changes", async () => {
  const { platformPrisma: db } = await import("./db");
  const { issueSession, verifyDatabaseSession } = await import("./auth/store");
  const { editShopGroup, groupRevision } = await import("./shop-group-editor");
  const { readShopState, encodeShopView } = await import("./etsy/shop-view");
  const workspaceId = "owner";
  await db.authAccount.create({ data: { id: "owner", email: "groups@example.test", passwordHash: "test", emailVerifiedAt: new Date() } });
  await db.authMembership.create({ data: { accountId: "owner", workspaceId } });
  await db.authWorkspace.create({ data: { id: "other", name: "Other" } });
  for (const [id, etsyShopId] of [["a", "34"], ["b", "35"], ["c", "36"], ["foreign", "37"]]) {
    await db.authWorkspaceShop.create({ data: {
      workspaceId: id === "foreign" ? "other" : workspaceId, id, etsyShopId, etsyUserId: "400", name: id, source: "managed",
    } });
  }
  const token = await issueSession({ id: "owner", workspaceId, sessionVersion: 1 }, "password");
  const owner = await verifyDatabaseSession(token);
  assert.ok(owner);
  const change: ShopGroupChange = { name: "Europe", operation: "create", id: "", version: "", shops: [], acknowledge: false, preserve: false };
  const first = await editShopGroup(owner, change);
  const second = await editShopGroup(owner, { ...change, name: "Production" });
  assert.ok(typeof first === "object" && typeof second === "object");
  async function snapshot(id: string) {
    const row = await db.shopGroup.findUniqueOrThrow({ where: { id } });
    const grants = await db.resourceGrant.findMany({ where: { workspaceId, target: "group:" + id } });
    return { ...change, operation: "update" as const, name: row.name, id, version: groupRevision(row, grants) };
  }
  const empty = await snapshot(first.id);
  assert.equal(await editShopGroup(owner, { ...empty, shops: ["foreign"] }), "invalid");
  assert.deepEqual(await editShopGroup(owner, { ...empty, shops: ["a", "a", "b"] }), first);
  assert.equal(await editShopGroup(owner, { ...empty, shops: ["a"] }), "stale");
  assert.deepEqual(await editShopGroup(owner, { ...await snapshot(second.id), shops: ["a"] }), second);
  const group = await readShopState(owner, await encodeShopView(owner, "group:" + first.id));
  assert.deepEqual(group.shops.map(s => s.id), ["a", "b"]);
  assert.equal((await readShopState(owner, await encodeShopView(owner, "all"))).shops.length, 3);
  const target = "group:" + first.id;
  await db.resourceGrant.create({ data: { workspaceId, kind: "Section", resourceId: "summer", target } });
  const saved = await snapshot(first.id);
  assert.equal(await editShopGroup(owner, { ...saved, operation: "delete", acknowledge: true }), "linked");
  assert.equal(await editShopGroup(owner, { ...saved, shops: ["b"] }), "confirm");
  await db.section.create({ data: { id: "summer", workspaceId, homeShopId: "c", name: "Summer", code: "SUM" } });
  await db.listing.create({ data: {
    workspaceId, shopRecordId: "a", sectionId: "summer", title: "Draft shirt", description: "Fixture", price: 1000,
  } });
  assert.equal(await editShopGroup(owner, { ...saved, shops: ["b"], acknowledge: true }), "drafts");
  assert.deepEqual(await editShopGroup(owner, { ...saved, shops: ["b"], acknowledge: true, preserve: true }), first);
  assert.equal((await db.section.findUniqueOrThrow({ where: { id: "summer" } })).homeShopId, "c");
  assert.equal(await db.resourceGrant.count({ where: { workspaceId, target: "shop:a" } }), 1);
  assert.equal(await db.resourceGrant.count({ where: { workspaceId, target } }), 1);
  assert.equal(await db.teamAssignment.count({ where: { workspaceId } }), 0);
  assert.deepEqual(await editShopGroup(owner, { ...await snapshot(second.id), operation: "delete", acknowledge: true }), { id: "" });
  await assert.rejects(editShopGroup({ ...owner, workspaceId: "other" }, change));
})
