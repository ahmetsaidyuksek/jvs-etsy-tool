import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import type { AuthSession } from "@/lib/auth/store";

let scratch: ScratchDb;
let db: typeof import("../db").platformPrisma;
let api: typeof import("./resources");
let session: AuthSession;
const workspaceId = "host";
const accountId = "guest";
const previous = { ...process.env };
const rights = {
  "resources.use": true, "resources.copy": true, "resources.edit": true, "resources.share": true,
  "designs.view": true, "settings.view": true, "settings.edit": true,
  "settings.shipping": true, "settings.returns": true, "settings.readiness": true, "settings.partners": true,
};
const membership = (shopRecordId: string) => ({ accountId, workspaceId, shopRecordId });
const where = (id: string) => ({ accountId_workspaceId_shopRecordId: membership(id) });
function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  process.env.SESSION_SECRET = "assigned-resource-fixture".repeat(3);
  process.env.VERCEL_ENV = "development";
  ({ platformPrisma: db } = await import("../db"));
  api = await import("./resources");
  const store = await import("../auth/store");
  const now = new Date();
  await db.authWorkspace.createMany({ data: [workspaceId, "personal", "foreign"].map(id => ({ id, name: id })) });
  await db.authAccount.create({ data: { id: accountId, email: "guest@example.test", passwordHash: "fixture", emailVerifiedAt: now } });
  await db.authMembership.createMany({ data: [
    { accountId, workspaceId: "personal", role: "owner" },
    { accountId, workspaceId, role: "member" },
    { accountId, workspaceId: "foreign", role: "member" },
  ] });
  const token = await store.issueSession({ id: accountId, workspaceId: "personal", sessionVersion: 1 }, "password", now);
  assert.ok(token);
  const verified = await store.verifyDatabaseSession(token);
  assert.ok(verified?.mfaVerifiedAt);
  session = verified;
  const shops = ["home", "target", "readOnly", "archived", "unassigned", "other"];
  for (const id of shops) {
    const wid = id === "other" ? "foreign" : workspaceId;
    await db.authWorkspaceShop.create({ data: { workspaceId: wid, id, name: id, etsyShopId: id, archivedAt: id === "archived" ? now : null } });
    if (id !== "unassigned") await db.teamAssignment.create({ data: {
      ...membership(id), workspaceId: wid, overrides: JSON.stringify({ ...rights, "resources.share": id !== "readOnly" }),
    } });
  }
  await db.section.create({ data: { workspaceId, id: "art", homeShopId: "home", name: "Art", code: "ART" } });
  await db.section.create({ data: { workspaceId, id: "restricted", homeShopId: "unassigned", name: "Secret", code: "SEC" } });
  await db.section.create({ data: { workspaceId: "foreign", id: "foreign-item", homeShopId: "other", name: "Foreign", code: "FRN" } });
});

after(async () => {
  await db?.$disconnect();
  scratch?.cleanup();
  for (const key of ["DATABASE_URL", "SESSION_SECRET", "VERCEL_ENV"]) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

test("sharing requires active assignments on both ends and never modifies a pre-existing link", async () => {
  const operation = "resources.share";
  const request = (destination: string, record = "art", id = "home") => api.changeResource(session, id,
    form({ operation, kind: "Section", record, destination }));
  const panel = await api.resourcePanel(session, "home");
  assert.deepEqual(panel.flatMap(r => r.targets.map(s => s.id)), ["target"]);
  for (const shop of ["home", "unassigned", "readOnly", "other", "archived", "group:x"]) await assert.rejects(request(shop));
  await assert.rejects(request("target", "restricted"));
  await assert.rejects(request("target", "foreign-item"));
  await db.teamAssignment.update({ where: where("target"), data: { expiresAt: new Date(0) } });
  await assert.rejects(request("target"));
  await db.teamAssignment.update({ where: where("target"), data: { expiresAt: null } });
  assert.equal(await request("target"), "saved");
  await assert.rejects(request("target"));
  await assert.rejects(request("home", "art", "target"));
  assert.equal(await db.resourceGrant.count({ where: { workspaceId } }), 1);
});

test("impact changes require a new confirmation and a linked copy is independent", async () => {
  const get = async () => (await api.resourcePanel(session, "home")).find(s => s.id === "art")!.edit!;
  const first = await get();
  assert.deepEqual(first.named.sort(), ["home", "target"]);
  const edit = (revision: string, confirm = "yes", id = "home") => api.changeResource(session, id, form({
    operation: "resources.edit", kind: "Section", record: "art", name: "Prints", revision, confirm,
  }));
  await assert.rejects(edit(first.revision, ""));
  await assert.rejects(edit(first.revision, "yes", "target"));
  await db.shopGroup.create({ data: { id: "outer", workspaceId, name: "Shared", shopIds: '["unassigned","target"]' } });
  await db.resourceGrant.create({ data: { workspaceId, kind: "Section", resourceId: "art", target: "group:outer" } });
  await assert.rejects(edit(first.revision));
  const preview = await get();
  assert.equal(preview.others, 1);
  assert.equal(await edit(preview.revision), "saved");
  const copy = (record: string) => api.changeResource(session, "target", form({ operation: "resources.copy", kind: "Section", record }));
  await assert.rejects(copy("restricted"));
  assert.equal(await copy("art"), "copied");
  const item = await db.section.findFirstOrThrow({ where: { workspaceId, homeShopId: "target" } });
  assert.notEqual(item.id, "art");
  assert.notEqual(item.code, "ART");
  await db.section.update({ where: { id: item.id }, data: { name: "Local" } });
  assert.equal((await db.section.findUniqueOrThrow({ where: { id: "art" } })).name, "Prints");
  assert.equal(await db.resourceGrant.count({ where: { workspaceId } }), 2);
  const remove = async (key: string) => db.teamAssignment.update({
    where: where("target"), data: { overrides: JSON.stringify({ ...rights, [key]: false }) },
  });
  try {
    await remove("resources.copy");
    await assert.rejects(copy("art"));
    await remove("designs.view");
    await assert.rejects(copy("art"));
    await remove("settings.edit");
    await assert.rejects(api.changeDefault(session, "target", form({ field: "shipping", value: "123" })));
    await remove("resources.edit");
    await assert.rejects(edit(preview.revision, "yes", "target"));
  } finally {
    await db.teamAssignment.update({ where: where("target"), data: { overrides: JSON.stringify(rights) } });
  }
  assert.equal(await db.section.count({ where: { workspaceId, homeShopId: "target" } }), 1);
});

test("assigned defaults use the selected registry row and reject arbitrary keys, malformed IDs and revoked access", async () => {
  const set = (field: string, value: string) => api.changeDefault(session, "home", form({ field, value }));
  for (const field of ["__proto__", "session", "drive", "sync", "default_shipping_profile_id"]) await assert.rejects(set(field, "101"));
  for (const value of ["1,2", "-1", "0", "Etsy", "42.1"]) await assert.rejects(set("shipping", value));
  for (const [shopRecordId, shippingProfileId] of [["home", "123"], ["target", "555"]]) {
    await db.listing.create({ data: {
      workspaceId, shopRecordId, origin: "imported", title: "Fixture", description: "", price: 100,
      etsyListingId: shippingProfileId, shippingProfileId, returnPolicyId: "321",
      readinessStateId: "878", productionPartnerIds: '["456","789"]',
    } });
  }
  await assert.rejects(set("shipping", "555"));
  await assert.rejects(set("shipping", "321"));
  await assert.rejects(set("partners", "123"));
  const partial = { ...rights, "settings.shipping": false, "settings.partners": false };
  await db.teamAssignment.update({ where: where("home"), data: { overrides: JSON.stringify(partial) } });
  assert.deepEqual((await api.assignedDefaults(session, "home")).map(s => s.field), ["returns", "readiness"]);
  await assert.rejects(set("shipping", "123"));
  await assert.rejects(set("partners", "456"));
  assert.equal(await set("returns", "321"), "saved");
  assert.equal(await set("readiness", "878"), "saved");
  assert.equal(await set("returns", ""), "saved");
  assert.equal(await set("readiness", ""), "saved");
  await db.teamAssignment.update({ where: where("home"), data: { overrides: JSON.stringify(rights) } });
  assert.equal(await set("shipping", "123"), "saved");
  await assert.rejects(set("partners", "456, 456"));
  assert.equal(await set("partners", "456, 789"), "saved");
  assert.equal((await api.assignedDefaults(session, "home")).find(s => s.field === "shipping")?.value, "123");
  assert.equal((await api.assignedDefaults(session, "target")).every(r => !r.value), true);
  const filter = { workspaceId, shopRecordId: "home", key: api.safeSettings.partners };
  assert.equal((await db.authWorkspaceShopSetting.findFirstOrThrow({ where: filter })).value, '["456","789"]');
  assert.equal(await db.setting.count({ where: { workspaceId } }), 0);
  assert.equal(await set("shipping", ""), "saved");
  await db.teamAssignment.delete({ where: where("home") });
  await assert.rejects(set("returns", "321"));
  await assert.rejects(api.resourcePanel(session, "home"));
  assert.equal(await db.authWorkspaceShopSetting.count({ where: { workspaceId } }), 1);
});
