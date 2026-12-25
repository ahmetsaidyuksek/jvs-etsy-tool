import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope } from "../../test-support/business-test";
import { createScratchDb } from "../../test-support/scratch-db";
import assert from "node:assert/strict";
import { after, before } from "node:test";
import { ownerKey } from "../owner-recent";

let scratch: Awaited<ReturnType<typeof createScratchDb>>;
let reports: typeof import("./reports");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  reports = await import("./reports");
});

after(async () => {
  await (await import("../db")).platformPrisma.$disconnect();
  scratch.cleanup();
});

test("assigned workspace and overlapping groups apply each permission independently and revoke immediately", async () => {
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
  const membership = { workspaceId, accountId: actor.accountId };
  await db.authWorkspace.create({ data: { id: "different", name: "Other workspace" } });
  await db.authMembership.create({ data: { accountId: actor.accountId, workspaceId: "different", role: "member" } });
  const grants = [
    ["sales.count", "sales.revenue", "sales.cost", "sales.profit", "listings.view"],
    ["sales.revenue", "sales.cost"],
    ["sales.count"],
    ["sales.cost"],
    ["sales.revenue"],
    ["sales.revenue"],
    ["listings.view"],
  ];
  for (const [index, permissions] of grants.entries()) {
    const shopRecordId = "r" + index;
    const workspace = index === 5 ? "different" : workspaceId;
    const target = { workspaceId: workspace, shopRecordId };
    await db.authWorkspaceShop.create({ data: {
      id: shopRecordId, workspaceId: workspace, etsyShopId: String(900 + index), name: index === 4 ? "Private shop" : shopRecordId,
    } });
    if (index !== 4) await db.teamAssignment.create({ data: {
      ...target, accountId: actor.accountId, overrides: JSON.stringify(Object.fromEntries(permissions.map(p => [p, true]))),
    } });
    await db.saleOrder.create({ data: {
      ...target, id: "receipt-" + index, createdAt: new Date("2025-01-31T23:59:00Z"),
      totalCents: 1500 * (index + 1), refundCents: 500, currency: "USD",
    } });
    await db.authWorkspaceShopExpense.create({ data: {
      ...target, ...range, currency: "USD", etsyFees: BigInt(100), production: BigInt(20), shipping: BigInt(30), ads: BigInt(40), other: BigInt(10),
    } });
    await db.listing.create({ data: { ...target, title: "Sensitive listing", description: "Never expose", price: 4700 } });
  }
  await db.saleOrder.createMany({ data: [
    { workspaceId, shopRecordId: "r0", id: "earlier", createdAt: new Date("2024-12-31T23:59:59Z"), totalCents: 999 },
    { workspaceId, shopRecordId: "r0", id: "later", createdAt: new Date("2025-02-01"), totalCents: 999 },
    { workspaceId, shopRecordId: "r0", id: "unpaid", createdAt: new Date(range.from), isPaid: false, totalCents: 999 },
    { workspaceId, shopRecordId: "r0", id: "euro", createdAt: new Date(range.from), currency: "EUR", totalCents: 123 },
    { workspaceId, shopRecordId: "r0", id: "jpy", createdAt: new Date(range.from), currency: "JPY", totalCents: 40000 },
  ] });
  for (const [id, shopIds] of [["shared", ["r0","r4","r0"]], ["visible", ["r0","r1"]], ["private", ["r4"]], ["other", ["r5"]]] as const) {
    await db.shopGroup.create({ data: { id, name: id === "shared" ? "Hidden title" : id,
      workspaceId: id === "other" ? "different" : workspaceId, shopIds: JSON.stringify(shopIds) } });
  }
  const report = (group = "", report = workspaceId) => reports.assignedReport(actor, { report, group, ...range });
  const { assignedShops } = await import("./access");
  const reportLinks = reports.reportWorkspaces(await assignedShops(actor));
  assert.deepEqual(reportLinks.map(row => row.id).sort(), ["different", workspaceId].sort());
  const all = await report();
  assert.ok(all);
  const key=ownerKey(actor.accountId,workspaceId);
  const overview=()=>reports.managedOverview(actor,key,range);
  const summary=await overview();
  assert.ok(summary);
  assert.equal(summary.total,5);
  assert.deepEqual(summary.coverage,{listings:2,orders:2,revenue:2,cost:3,profit:1});
  assert.deepEqual(summary.totals,all.totals);
  assert.deepEqual(summary.charts.money.find(c=>c.currency==="USD")?.profit,[{id:"r0",name:"r0",value:800}]);
  assert.deepEqual(summary.charts.orders.map(item=>item.id),["r0","r2"]);
  assert.doesNotMatch(JSON.stringify(summary), /Private shop|Sensitive listing|Never expose|receipt-|other|different|@/i);
  assert.equal(await reports.managedOverview(actor,workspaceId,range),null);
  assert.equal(await reports.managedOverview(actor,ownerKey("another-user",workspaceId),range),null);
  assert.equal(await reports.managedOverview(actor,ownerKey(actor.accountId,actor.workspaceId),range),null);
  assert.equal(await reports.managedOverview(actor,key,{...range,from:"2025-02-30"}),null);
  assert.equal(await reports.managedOverview(actor,[key],range),null);
  assert.equal((await reports.managedOverview(actor,key,{from:range.from,to:range.from}))?.totals.orders,3);
  await db.teamAssignment.create({data:{...membership,shopRecordId:"r4",fixedRole:"fixed:designer",overrides:"{}"}});
  const withDesigner=await overview();
  assert.equal(withDesigner?.total,6);
  assert.deepEqual(withDesigner?.totals,all.totals);
  assert.deepEqual(withDesigner?.charts,summary.charts);
  assert.deepEqual(withDesigner?.rows.find(row=>row.id==="r4"),{
    id:"r4",name:"Private shop",role:"Designer",financial:false,orders:null,listings:null,amounts:[],
  });
  await db.teamAssignment.deleteMany({where:{...membership,shopRecordId:"r4"}});
  assert.equal((await overview())?.total,5);
  assert.deepEqual(all.rows.map(row => row.id).sort(), ["r0","r1","r2","r3","r6"]);
  assert.equal(all.totals.orders, 5);
  assert.equal(all.totals.listings, 2);
  assert.equal(all.rows.find(row => row.id === "r1")?.orders, null);
  assert.equal(all.rows.find(row => row.id === "r1")?.amounts[0].profit, null);
  assert.deepEqual(all.rows.find(row => row.id === "r2")?.amounts, []);
  assert.deepEqual(all.rows.find(row => row.id === "r3")?.amounts,
    [{ currency: "USD", revenue: null, cost: 200, profit: null }]);
  assert.deepEqual(all.totals.amounts.find(row => row.currency === "USD"),
    { currency: "USD", revenue: 3500, cost: 600, profit: 800 });
  assert.deepEqual(all.totals.amounts.find(row => row.currency === "EUR"),
    { currency: "EUR", revenue: 123, cost: null, profit: null });
  assert.equal(all.totals.amounts.find(row => row.currency === "JPY")?.revenue, 400);
  assert.doesNotMatch(JSON.stringify(all), /Hidden title|Private shop|Sensitive listing|Never expose|receipt-|other|different/i);
  assert.deepEqual(all.choices, [{ id: "shared", name: null }, { id: "visible", name: "visible" }]);
  assert.equal((await report("shared"))?.totals.orders, 4);
  assert.equal((await report("visible"))?.totals.listings, 1);
  assert.equal(await report("private"), null);
  assert.equal(await report("other"), null);
  assert.equal(await report("shared", "different"), null);
  assert.equal((await report("other", "different"))?.rows[0].id, "r5");
  assert.equal(await reports.assignedReport(actor, { report: workspaceId, ...range, from: "2025-02-31" }), null);
  await db.teamAssignment.updateMany({ where: { ...membership, shopRecordId: "r1" }, data: {
    overrides: JSON.stringify({ "sales.revenue": true, "sales.cost": true, "sales.profit": true }),
  } });
  await db.authWorkspaceShopExpense.deleteMany({ where: { workspaceId, shopRecordId: "r1" } });
  const incomplete = await report();
  assert.equal((await overview())?.missingCosts,true);
  assert.equal(incomplete?.totals.amounts.find(row => row.currency === "USD")?.profit, null);
  await db.teamAssignment.updateMany({ where: { ...membership, shopRecordId: "r1" },
    data: { overrides: JSON.stringify({ "sales.revenue": true, "sales.cost": true }) } });
  await db.teamAssignment.deleteMany({ where: { ...membership, shopRecordId: "r0" } });
  assert.equal(await report("shared"), null);
  const changed = await report("visible");
  assert.ok(changed);
  assert.equal(changed.totals.orders, null);
  assert.equal(changed.show.profit, false);
  assert.equal(changed.choices[0].name, null);
  await db.teamAssignment.updateMany({ where: membership, data: { expiresAt: new Date(0) } });
  assert.equal(await overview(),null);
  assert.equal(await report(), null);
  await db.teamAssignment.updateMany({ where: membership, data: { expiresAt: null } });
  await db.authMembership.updateMany({ where: membership, data: { suspendedAt: new Date() } });
  assert.equal(await overview(),null);
  assert.equal(await report(), null);
  assert.ok(await report("other", "different"));
  await db.authWorkspaceShop.update({ where: { id: "r5" }, data: { archivedAt: new Date() } });
  assert.equal(await reports.managedOverview(actor,ownerKey(actor.accountId,"different"),range),null);
  assert.equal(await report("other", "different"), null);
  await db.authWorkspaceShop.update({ where: { id: "r5" }, data: { archivedAt: null } });
  // Cross SQLite's parameter limit, including compound membership keys.
  for(let batch=0;batch<11;batch++){
    const shops=Array.from({length:100},(_,i)=>({
      workspaceId:"different",id:"bulk"+(batch*100+i),etsyShopId:String(80000+batch*100+i),
    }));
    await db.authWorkspaceShop.createMany({data:shops});
    await db.teamAssignment.createMany({data:shops.map(s=>({
      workspaceId:s.workspaceId,accountId:actor.accountId,shopRecordId:s.id,
      overrides:JSON.stringify({"sales.count":true}),
    }))});
  }
  const large=await reports.assignedReport(actor,{report:"different",...range});
  assert.equal(large?.rows.length,1101);
  assert.equal(large?.rows.filter(r=>r.orders===0).length,1100);
  const last=await reports.managedOverview(actor,ownerKey(actor.accountId,"different"),{...range,page:"999"});
  assert.equal(last?.total,1101);
  assert.equal(last?.page,45);
  assert.equal(last?.rows.length,1);
  assert.deepEqual(last?.totals,large?.totals);
  assert.equal(last?.charts.orders.length,5);
  await db.authSession.delete({ where: { tokenHash: actor.tokenHash } });
  await assert.rejects(report("other", "different"));

});
