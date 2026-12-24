import "../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope } from "../test-support/business-test";
import assert from "node:assert/strict";
import { after, before } from "node:test";
import { createScratchDb, type ScratchDb } from "../test-support/scratch-db";
import type { ListingDefaults } from "./settings";

let scratch: ScratchDb;
let db: typeof import("@/lib/db").prisma;
let settings: typeof import("./settings");

const original: ListingDefaults = {
  shippingProfileId: "1", returnPolicyId: "2", readinessStateId: "3",
  taxonomyId: 10, whoMade: "i_did", whenMade: "made_to_order", productionPartnerIds: ["4"],
};
const changed: ListingDefaults = {
  shippingProfileId: "5", returnPolicyId: "6", readinessStateId: "7",
  taxonomyId: 20, whoMade: "collective", whenMade: "2010_2019", productionPartnerIds: ["8"],
};

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  ({ prisma: db } = await import("@/lib/db"));
  settings = await import("./settings");
});
after(async () => {
  if (db) await db.$disconnect();
  scratch?.cleanup();
});

test("separate Settings tabs cannot overwrite each other's defaults", async () => {
  await settings.saveListingDefaults(original);
  await settings.saveListingDefaults(changed, "production");
  assert.deepEqual(await settings.getListingDefaults(), {
    ...original,
    whoMade: changed.whoMade,
    whenMade: changed.whenMade,
    productionPartnerIds: changed.productionPartnerIds,
  });
  await settings.saveListingDefaults({ ...original, taxonomyId: 50 }, "general");
  const result = await settings.getListingDefaults();
  assert.equal(result.taxonomyId, 50);
  assert.equal(result.whoMade, changed.whoMade);
  assert.deepEqual(result.productionPartnerIds, changed.productionPartnerIds);
});

test("scoped application changes only selected fields on app drafts and profiles, never imported or active listings", async () => {
  const data = {
    title: "Settings scope test", description: "Synthetic", price: 100,
    shippingProfileId: "1", taxonomyId: 10, whoMade: "i_did", whenMade: "made_to_order", productionPartnerIds: '["4"]',
  };
  const draft = await db.listing.create({ data: { ...data, origin: "app", state: "draft", syncStatus: "synced" } });
  const imported = await db.listing.create({ data: { ...data, origin: "imported", state: "draft" } });
  const active = await db.listing.create({ data: { ...data, origin: "app", state: "active" } });
  const profile = await db.listingProfile.create({ data: { name: "Settings profile", description: data.description, price: 100, taxonomyId: 10, shippingProfileId: "1", whoMade: "i_did", productionPartnerIds: '["4"]' } });
  const applied = await settings.applyDefaultsToDrafts(changed, "production");
  assert.equal(applied.listings, 1);
  assert.equal(applied.profiles, 1);
  const d = await db.listing.findUniqueOrThrow({ where: { id: draft.id } });
  assert.equal(d.whoMade, "collective");
  assert.equal(d.productionPartnerIds, '["8"]');
  assert.equal(d.shippingProfileId, "1");
  assert.equal(d.taxonomyId, 10);
  assert.equal(d.syncStatus, "dirty");
  const p = await db.listingProfile.findUniqueOrThrow({ where: { id: profile.id } });
  assert.equal(p.shippingProfileId, "1");
  assert.equal(p.productionPartnerIds, '["8"]');
  for (const row of [imported, active]) {
    const got = await db.listing.findUniqueOrThrow({ where: { id: row.id } });
    assert.equal(got.whoMade, "i_did");
    assert.equal(got.productionPartnerIds, '["4"]');
  }
  await settings.applyDefaultsToDrafts(original, "general");
  assert.equal((await db.listing.findUniqueOrThrow({ where: { id: draft.id } })).productionPartnerIds, '["8"]');
});
