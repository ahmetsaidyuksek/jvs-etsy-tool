import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope } from "../../test-support/business-test";
import { createScratchDb } from "../../test-support/scratch-db";
import assert from "node:assert/strict";
import { after, before } from "node:test";

let scratch: Awaited<ReturnType<typeof createScratchDb>>;
let expenses: typeof import("./expenses");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  expenses = await import("./expenses");
});

after(async () => {
  await (await import("../db")).platformPrisma.$disconnect();
  scratch.cleanup();
});

test("expense changes require a current grant, a matching shop and the latest period version", async () => {
  const { getBusinessScope } = await import("../business-scope");
  const { platformPrisma: db } = await import("../db");
  const { session } = await getBusinessScope();
  assert.ok(session);
  const shop = { id: "delegated-market", workspaceId: "owner", etsyShopId: "91" };
  const actor = {
    ...session, sub: "invited", accountId: "invited", workspaceId: "member-private", legacyAccess: false,
    email: "invited@example.invalid", tokenHash: "assigned-fixture", mfaVerifiedAt: new Date(),
  };
  await db.authWorkspace.create({ data: { id: actor.workspaceId, name: "Private" } });
  await db.authAccount.create({ data: {
    id: actor.accountId, email: actor.email, emailVerifiedAt: new Date(), passwordHash: "unused",
    sessions: { create: { tokenHash: actor.tokenHash, workspaceId: actor.workspaceId, accountVersion: actor.version,
      method: "password", expiresAt: new Date(Date.now() + 600_000), mfaVerifiedAt: actor.mfaVerifiedAt } },
    memberships: { create: [{ workspaceId: actor.workspaceId, role: "owner" }, { workspaceId: shop.workspaceId, role: "member" }] },
  } });


  const workspaceId = shop.workspaceId;
  const range = { from: "2025-01-01", to: "2025-01-31" };

  const { assignedExpenses } = expenses;
  const accountId = actor.accountId;
  const selected = { workspaceId, shopRecordId: shop.id };
  const where = { ...selected, accountId };
  const overrides = JSON.stringify({ "sales.cost": true, "sales.expenses": true });
  const key = { ...range, currency: "USD" };
  const amounts = { etsyFees: "3,12", production: "1", shipping: "2.15", ads: "0", other: "0.05" };
  const form = (mode: string, fields: Record<string, string> = {}) => {
    const data = new FormData();
    for (const [field, value] of Object.entries({ operation: mode, page: "0", ...key, ...amounts, ...fields })) data.set(field, value);
    return data;
  };
  const run = (mode: string, fields?: Record<string, string>) => assignedExpenses(actor, shop.id, form(mode, fields));
  await db.authWorkspaceShop.create({ data: shop });
  await db.authWorkspaceShop.create({ data: { ...shop, id: "private-shop", etsyShopId: "92", name: "Hidden" } });
  await db.authWorkspaceShopExpense.create({ data: { workspaceId, shopRecordId: "private-shop", ...key,
    etsyFees: BigInt(100), production: BigInt(203), shipping: BigInt(500), ads: BigInt(5000), other: BigInt(998877),
  } });
  await db.teamAssignment.create({ data: { ...where, overrides: JSON.stringify({ "sales.cost": true }) } });
  assert.equal((await run("create")).status, "blocked");
  assert.equal((await assignedExpenses(session, shop.id)).status, "blocked");
  await db.teamAssignment.updateMany({ where, data: { overrides } });
  assert.equal((await assignedExpenses(actor, "private-shop", form("create"))).status, "blocked");
  const initial = await run("create", { shopRecordId: "private-shop", workspaceId: actor.workspaceId });
  assert.equal(initial.status, "created");
  assert.equal(initial.items.length, 1);
  const first = initial.items[0];
  assert.equal(first.values.etsyFees, "3.12");
  assert.equal(first.total, 632);
  assert.equal(first.scale, 100);
  assert.deepEqual(first.values, { ...amounts, etsyFees: "3.12", production: "1.00", ads: "0.00" });
  assert.doesNotMatch(JSON.stringify(initial), /private-shop|Hidden|998877|member-private|owner/i);
  assert.equal((await run("create")).status, "conflict");
  const edited = await run("edit", { version: first.version, ads: "1.23" });
  assert.equal(edited.status, "saved");
  assert.equal(edited.items[0].total, 755);
  assert.equal((await run("edit", { version: first.version, ads: "25" })).status, "conflict");
  assert.equal((await run("delete", { version: first.version, confirm: "yes" })).status, "conflict");
  const current = edited.items[0].version;
  assert.equal((await run("delete", { version: current })).status, "invalid");
  const bad: Record<string, string>[] = [
    { from: "2025-02-30" }, { from: "2025-02-01" }, { to: "2999-01-02" }, { from: "2020-01-01" },
    { currency: "usd!" }, { currency: "JPY" }, { shipping: "-3" }, { ads: "1.001" },
    { shipping: "1e3" }, { shipping: "10000000000" }, { currency: "KWD", other: "9999999999" },
  ];
  for (const patch of bad) {
    assert.equal((await run("create", patch)).status, "invalid");
  }
  const forged = form("create");
  forged.append("currency", "GBP");
  assert.equal((await assignedExpenses(actor, shop.id, forged)).status, "invalid");
  const kwd = await run("create", { currency: "kwd", etsyFees: "1,234" });
  assert.equal(kwd.status, "created");
  assert.equal(kwd.items.find(r => r.currency === "KWD")?.values.etsyFees, "1.234");
  assert.equal((await run("delete", { version: current, confirm: "yes" })).status, "deleted");
  assert.equal(await db.authWorkspaceShopExpense.count({ where: selected }), 1);
  assert.equal((await db.authWorkspaceShopExpense.findFirstOrThrow({ where: { shopRecordId: "private-shop" } })).other, BigInt(998877));
  assert.equal(await db.teamEvent.count({ where: { ...selected, actorId: accountId, action: "sales.expenses", result: "ok" } }), 4);
  await db.authWorkspaceShop.update({ where: { id: shop.id }, data: { archivedAt: new Date() } });
  assert.deepEqual((await run("create")).items, []);
  await db.authWorkspaceShop.update({ where: { id: shop.id }, data: { archivedAt: null } });
  await db.teamAssignment.updateMany({ where, data: { expiresAt: new Date(0) } });
  assert.equal((await run("create")).status, "blocked");
  await db.teamAssignment.updateMany({ where, data: { expiresAt: null, overrides: JSON.stringify({ "sales.cost": true }) } });
  assert.equal((await run("create")).status, "blocked");
  await db.teamAssignment.updateMany({ where, data: { overrides } });
  await db.authMembership.updateMany({ where: { workspaceId, accountId }, data: { suspendedAt: new Date() } });
  assert.equal((await run("create")).status, "blocked");
  await db.authMembership.updateMany({ where: { workspaceId, accountId }, data: { suspendedAt: null } });
  await db.teamAssignment.deleteMany({ where });
  assert.deepEqual((await assignedExpenses(actor, shop.id)).items, []);
  assert.equal((await run("create")).status, "blocked");
  assert.equal(await db.authWorkspaceShopExpense.count({ where: selected }), 1);
});
