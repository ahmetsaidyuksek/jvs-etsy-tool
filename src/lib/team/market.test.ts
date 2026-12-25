import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope } from "../../test-support/business-test";
import { createScratchDb } from "../../test-support/scratch-db";
import assert from "node:assert/strict";
import { after, before } from "node:test";

let scratch: Awaited<ReturnType<typeof createScratchDb>>;
let market: typeof import("./market");
let client: typeof import("../etsy/client");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  market = await import("./market");
  client = await import("../etsy/client");
});

after(async () => {
  await (await import("../db")).platformPrisma.$disconnect();
  scratch.cleanup();
});

test("status preview rejects mixed shops, duplicate IDs, and unexpected states", () => {
  const rows = [{ etsyListingId: "201", state: "inactive" }, { etsyListingId: "202", state: "active" }];
  const listing = { shop_id: 9, listing_id: 201, state: "active" };
  assert.deepEqual(market.statusPlan("9", rows, [listing], "active"), [rows[0]]);
  assert.deepEqual(market.statusPlan("9", rows, [], "active"), []);
  assert.deepEqual(market.statusPlan("9", rows, [{ ...listing, listing_id: 202 }], "active"), []);
  assert.throws(() => market.statusPlan("9", rows, [listing, { ...listing, shop_id: 8 }], "active"));
  assert.throws(() => market.statusPlan("9", rows, [listing, listing], "active"));
  assert.throws(() => market.statusPlan("9", rows, [{ ...listing, state: "draft" }], "active"));
});

test("buyer lookup scopes its GET and returns only masked initials", async () => {
  const store = {
    load: async () => ({ accessToken: "fake", refreshToken: "fake", expiresAt: new Date(Date.now() + 3_600_000) }),
    save: async () => {},
  };
  const row = { shop_id: 9, receipt_id: 1234, name: "Sample Customer", buyer_email: "buyer@example.invalid" };
  const mock = (async (input: string | URL | Request, init?: RequestInit) => {
    assert.match(String(input), /\/shops\/9\/receipts\/1234$/);
    assert.equal(init?.method ?? "GET", "GET");
    return new Response(JSON.stringify(row), { status: 200 });
  }) as typeof fetch;
  const api = new client.RealEtsyApi(store, "9", { fetch: mock });
  assert.equal(await api.getMaskedBuyer("1234"), "S••• · b•••@•••");
  assert.equal(client.maskBuyer(null, null), null);
  await assert.rejects(api.getMaskedBuyer("12/34"));
  row.shop_id = 10;
  await assert.rejects(api.getMaskedBuyer("1234"));
  row.shop_id = 9;
  row.receipt_id = 5678;
  await assert.rejects(api.getMaskedBuyer("1234"));
});

test("a normal business scope cannot use delegated auth or send drafts", async () => {
  const { assignedTokenStore } = await import("../etsy/shop-registry");
  const { getBusinessScope } = await import("../business-scope");
  const { ETSY_WRITES_ENABLED } = await import("../etsy/write-guard");
  const { session, shop } = await getBusinessScope();
  assert.ok(session && shop);
  assert.equal(ETSY_WRITES_ENABLED, false);
  await assert.rejects(assignedTokenStore());
  for (const action of ["sales.buyer", "sections.sync", "sync.preview", "sync.apply", "listings.push"] as const) {
    await assert.rejects(market.marketAction(session, shop.id, action, "1234", ""));
  }
  assert.equal(await (await import("../db")).prisma.listing.count(), 0);
});

test("the status comparison pages both ways and rejects count or boundary drift", () => {
  const first = { state: "sold_out" as const, page: 1, pages: 2, total: 53, first: "1", last: "50", changes: [] };
  assert.deepEqual(market.pullPage({ state: "sold_out", direction: "next", previous: first }), { state: "sold_out", page: 2 });
  assert.deepEqual(market.validateBatch(2, "next", first, 53, ["50","51","52","53"]), ["51","52","53"]);
  assert.throws(() => market.validateBatch(2, "next", first, 53, ["49","51","52","53"]));
  assert.throws(() => market.validateBatch(2, "next", first, 54, ["50","51","52","53","54"]));
  assert.throws(() => market.validateBatch(2, "next", first, 53, ["50","51","52"]));
  assert.throws(() => market.pullPage({ state: "active", direction: "next", previous: first }));
  assert.throws(() => market.pullPage({ state: "invalid", direction: "first" }));
  const second = { ...first, page: 2, first: "51", last: "53" };
  assert.throws(() => market.pullPage({ state: "sold_out", direction: "next", previous: second }));
  const ids = Array.from({length: 51}, (_, index) => String(index + 1));
  assert.deepEqual(market.validateBatch(1, "previous", second, 53, ids), ids.slice(0, 50));
});

test("delegated preview, confirmed status pull and revoked access use one assigned shop", async t => {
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
  await db.authWorkspaceShop.create({ data: shop });
  const assignment = { accountId: actor.accountId, workspaceId: shop.workspaceId, shopRecordId: shop.id };
  await db.teamAssignment.create({ data: { ...assignment, overrides: JSON.stringify({
    "listings.view": true, "sync.preview": true, "sync.apply": true, "sales.details": true, "sales.buyer": true,
    "listings.push": true, "sections.view": true, "sections.sync": true,
  }) } });
  const target = { workspaceId: shop.workspaceId, shopRecordId: shop.id };
  const imported = await db.listing.create({ data: { ...target, origin: "imported", state: "inactive",
    etsyListingId: "101", title: "Original", price: 2324, description: "Unchanged" } });
  await db.saleOrder.create({ data: { ...target, id: "1201", createdAt: new Date() } });
  const local = () => db.listing.findUniqueOrThrow({ where: { id: imported.id } });
  let reads = 0;
  let revoke = false;
  t.mock.method(globalThis, "fetch", async () => { throw new Error("Real HTTP disabled"); });
  t.mock.method(client.RealEtsyApi.prototype, "getShopListings", async () => {
    reads++;
    if (revoke) await db.teamAssignment.deleteMany({ where: assignment });
    return { count: 1, results: [{ listing_id: 101, shop_id: 91, state: "active", title: "Ignore", price: 999 }] };
  });
  t.mock.method(client.RealEtsyApi.prototype, "getMaskedBuyer", async (id: string) => {
    assert.equal(id, "1201");
    return client.maskBuyer("Sample Customer", "buyer@example.invalid");
  });
  t.mock.method(client.RealEtsyApi.prototype, "getShopSections", async () => [
    { shop_id: 91, shop_section_id: 321, title: "Remote collection" },
  ]);
  const refreshed = await market.marketAction(actor, shop.id, "sections.sync", "", "");
  assert.equal(refreshed.count, 1);
  const { readSectionSnapshot } = await import("../sections/remote");
  assert.deepEqual((await readSectionSnapshot(shop.workspaceId, shop.id))?.sections,
    [{ id: "321", title: "Remote collection" }]);
  const post = t.mock.method(client.RealEtsyApi.prototype, "createDraftListing", async () => {
    throw new Error("Unexpected Etsy write");
  });
  const draft = await db.listing.create({ data: {
    ...target, origin: "app", state: "draft", title: "Fixture gift", description: "Test description",
    quantity: 5, price: 1200, taxonomyId: 1234, shippingProfileId: "55", returnPolicyId: "66",
    readinessStateId: "77", tags: JSON.stringify(["gift"]), sku: "SAMPLE",
  } });
  await assert.rejects(market.marketAction(actor, shop.id, "listings.push", imported.id, ""));
  await assert.rejects(market.marketAction(actor, shop.id, "listings.push", draft.id, ""), /not ready/);
  const { realMediaSource } = await import("../sync/media");
  t.mock.method(realMediaSource, "describeDrive", async () => ({ name: "cover.jpg", mimeType: "image/jpeg", size: 1024 }));
  const readyDraft = await db.listing.update({ where: { id: draft.id }, data: {
    images: { create: { ...target, url: "/api/drive/thumbnail/file/fixture", rank: 1, driveFileId: "fixture", source: "mockup" } },
  } });
  assert.equal((await market.marketAction(actor, shop.id, "listings.push", draft.id, "")).result, "simulated");
  assert.equal(post.mock.callCount(), 0);
  assert.deepEqual(await db.listing.findUniqueOrThrow({ where: { id: draft.id } }), readyDraft);
  let preview: import("./market").MarketReply | undefined;
  const op = (action: "sync.preview" | "sync.apply", token = "") =>
    market.marketAction(actor, shop.id, action, "", token, { state: "active",
      direction: action === "sync.apply" ? "apply" : "first", previous: preview?.batch });
  const buyer = await market.marketAction(actor, shop.id, "sales.buyer", "1201", "");
  assert.equal(buyer.result, "buyer");
  assert.doesNotMatch(JSON.stringify(buyer), /Customer|example|buyer@/);
  await assert.rejects(market.marketAction(actor, shop.id, "sales.buyer", "1202", ""));
  preview = await op("sync.preview");
  assert.equal(preview.count, 1);
  assert.equal(preview.batch?.changes[0].id, "101");
  assert.doesNotMatch(JSON.stringify(preview), /price|amount|title|description/i);
  assert.ok(preview.confirmation);
  assert.deepEqual(await local(), imported);
  await assert.rejects(op("sync.apply", "changed"));
  assert.deepEqual(await local(), imported);
  assert.equal((await op("sync.apply", preview.confirmation)).count, 1);
  const saved = await local();
  assert.equal(saved.state, "active");
  assert.equal(saved.title, imported.title);
  assert.equal(saved.price, imported.price);
  assert.equal(saved.origin, "imported");
  await db.listing.update({ where: { id: imported.id }, data: { state: "inactive" } });
  preview = await op("sync.preview");
  revoke = true;
  await assert.rejects(op("sync.apply", preview.confirmation));
  assert.equal((await local()).state, "inactive");
  const calls = reads;
  await assert.rejects(op("sync.preview"));
  assert.equal(reads, calls);
});
