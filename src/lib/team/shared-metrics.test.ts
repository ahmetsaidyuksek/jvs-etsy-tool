import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before } from "node:test";
import { businessTest as test, seedBusinessScope } from "../../test-support/business-test";
import { createScratchDb } from "../../test-support/scratch-db";
import type { AuthSession } from "@/lib/auth/store";
import type { Permission } from "./permissions";

let scratch: Awaited<ReturnType<typeof createScratchDb>>;
let db: typeof import("../db").platformPrisma;
let reports: typeof import("./reports");
let session: AuthSession;
const beforeEnv = { DATABASE_URL: process.env.DATABASE_URL, VERCEL_ENV: process.env.VERCEL_ENV };
const where = { workspaceId: "owner", shopRecordId: "shared-shop" };
const range = { from: "2025-02-01", to: "2025-02-28" };
const actorId = "metrics-actor";

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  delete process.env.VERCEL_ENV;
  await seedBusinessScope();
  db = (await import("../db")).platformPrisma;
  reports = await import("./reports");
});
after(async () => {
  await db?.$disconnect();
  scratch?.cleanup();
  for (const [key,value] of Object.entries(beforeEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function grant(...keys: Permission[]) {
  await db.teamAssignment.updateMany({
    where: { ...where, accountId: actorId },
    data: { overrides: JSON.stringify(Object.fromEntries(keys.map(key => [key, true]))) },
  });
}

test("shop metrics enforce per-field grants, group boundaries, active selection, currencies and expense periods", async () => {
  const { getBusinessScope } = await import("../business-scope");
  const owner = (await getBusinessScope()).session!;
  session = { ...owner, sub: actorId, accountId: actorId, workspaceId: "personal", tokenHash: "shared-session",
    legacyAccess: false, email: "member@example.invalid", mfaVerifiedAt: new Date() };
  await db.authWorkspace.create({ data: { id: "personal", name: "Private" } });
  await db.authAccount.create({ data: {
    id: actorId, email: session.email, emailVerifiedAt: new Date(), passwordHash: "none",
    sessions: { create: { tokenHash: session.tokenHash, workspaceId: session.workspaceId, accountVersion: session.version,
      method: "password", expiresAt: new Date(Date.now() + 600000), mfaVerifiedAt: new Date() } },
    memberships: { create: [{ workspaceId: session.workspaceId, role: "owner" }, { workspaceId: where.workspaceId, role: "member" }] },
  } });
  for (const id of [where.shopRecordId, "other"]) {
    const scope = { workspaceId: where.workspaceId, shopRecordId: id };
    await db.authWorkspaceShop.create({ data: { workspaceId: scope.workspaceId, id, etsyShopId: id } });
    await db.saleOrder.create({ data: {
      ...scope, id: "order-" + id, status: "Private status " + id, totalCents: 12300, refundCents: 300, currency: "KWD",
      createdAt: new Date("2025-02-28T23:59:59.999Z"),
    } });
    await db.authWorkspaceShopExpense.create({ data: {
      ...scope, ...range, currency: "KWD", etsyFees: BigInt(500), production: BigInt(500), shipping: BigInt(100),
      ads: BigInt(100), other: BigInt(200),
    } });
    await db.teamAssignment.create({ data: { ...scope, accountId: actorId, overrides: '{"sales.count":true}' } });
    await db.section.create({ data: { workspaceId: scope.workspaceId, homeShopId: id, name: id, code: id === "other" ? "OT" : "SH" } });
    for (const actor of [actorId, owner.accountId]) {
      await db.teamEvent.create({ data: { ...scope, actorId: actor, action: actor === actorId ? "sales.details" : "sales.revenue",
        target: "private@example.test", createdAt: new Date("2025-02-28T21:10:00Z") } });
    }
  }
  await db.saleOrder.create({ data: {
    ...where, id: "old", createdAt: new Date("2025-01-31T11:00:00Z"), totalCents: 920000,
  } });
  const sales = () => reports.shopMetrics(session, where, true, range);
  const count = await sales();
  assert.ok(count);
  assert.equal(count.totals.orders, 1);
  assert.deepEqual(count.series, [{currency:"", values:{"2025-02-28":1}}]);
  assert.deepEqual(count.orders, []);
  assert.deepEqual(count.totals.amounts, []);
  assert.doesNotMatch(JSON.stringify(count), /KWD|Private status|order-other|12300/);
  const report = { report: where.workspaceId, ...range };
  assert.equal((await reports.assignedReport(session, report, where))?.totals.orders, 2);
  assert.equal(await reports.assignedReport(session, report, { ...where, workspaceId: "personal" }), null);
  assert.equal(await reports.shopMetrics(session, { ...where, workspaceId: "personal" }, true, range), null);
  assert.equal(await reports.shopMetrics(session, where, true, { from: ["2025-01-02"], to: range.to }), null);
  await grant("sales.details");
  const details = await sales();
  assert.equal(details?.totals.orders, null);
  assert.deepEqual(details?.series, []);
  assert.equal(details?.orders[0].id, "order-shared-shop");
  assert.equal(details?.orders[0].amount, null);
  assert.doesNotMatch(JSON.stringify(details), /KWD|order-other|12300/);
  await grant("sales.revenue", "sales.cost");
  const measured = await sales();
  assert.equal(measured?.totals.amounts[0].profit, null);
  assert.equal(measured?.history[0].profit, null);
  assert.deepEqual(measured?.series, [{currency:"KWD", values:{"2025-02-28":12000}}]);
  await grant("sales.revenue", "sales.cost", "sales.profit");
  const profit = await sales();
  assert.equal(profit?.history[0].profit, 118600);
  assert.deepEqual(profit?.totals.amounts, [{ currency: "KWD", revenue: 120000, cost: 1400, profit: 118600 }]);
  const otherRange = await reports.shopMetrics(session, where, true, { ...range, from: "2025-02-02" });
  assert.equal(otherRange?.totals.amounts[0].profit, null);
  await grant("designs.view", "profiles.use");
  const designer = await reports.shopMetrics(session, where, false, range);
  assert.deepEqual(designer?.work, { designs:1, profiles:0, mockups:null, resources:null });
  assert.equal(designer?.totals.orders, null);
  assert.deepEqual(designer?.totals.amounts, []);
  assert.equal(await reports.assignedReport(session, report, where), null);
});

test("own activity, shop activity and filters never reveal private targets or adjacent shops", async () => {
  const events = (input: Record<string,string> = {}) => reports.shopActivity(session, where, input);
  await grant("activity.own");
  const own = await events();
  assert.equal(own?.count, 1);
  assert.deepEqual(own?.choices, ["sales.details"]);
  assert.equal(own?.events[0].mine, true);
  assert.equal(await events({ action: "sales.revenue" }), null);
  await grant("activity.shop");
  const all = await events({ from: "2025-02-28", to: "2025-02-28", result: "ok" });
  assert.equal(all?.count, 2);
  assert.equal((await events({ action: "sales.revenue" }))?.count, 1);
  assert.doesNotMatch(JSON.stringify(all), /private@example|owner|other|metrics-actor/);
  await db.teamAssignment.deleteMany({ where: { ...where, accountId: actorId } });
  assert.equal(await events(), null);
  assert.equal(await reports.shopMetrics(session, where, false, range), null);
  assert.equal(await reports.assignedReport(session, { report: where.workspaceId, ...range }, where), null);
});
