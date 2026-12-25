import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createScratchDb } from "../../test-support/scratch-db";
import { inBusinessScope, seedBusinessScope } from "../../test-support/business-test";
import { enabledCount } from "@/lib/variations/combos";
import { selectValues, applySelection, resolveSelection } from "./shop-variations";
import type { VariationModel } from "@/lib/variations/types";

const model: VariationModel = {
  priceMode: "all",
  variations: [
    { name: "Size", isColor: false, values: [{ value: "S" }, { value: "M" }] },
    { name: "Color", isColor: true, values: [{ value: "Red", shade: "dark" }, { value: "Ivory", shade: "light" }] },
    { name: "Style", isColor: false, values: [{ value: "Classic" }, { value: "Vintage" }] },
  ],
  combos: [
    { keys: ["S", "Red", "Classic"], enabled: false, priceCents: null, costCents: null },
    { keys: ["M", "Red", "Classic"], priceCents: 1888, costCents: 720 },
  ],
};
const red = selectValues(model, [["M"], ["Red"], ["Classic"]]);
const ivory = selectValues(model, [["S"], ["Ivory"], ["Vintage"]]);

test("variation choices reject forged or disabled values, preserve prices and resolve distinct defaults explicitly", () => {
  for (const sizes of [[], ["X"], ["M", "M"], ["S"]]) {
    assert.throws(() => selectValues(model, [sizes, ["Red"], ["Classic"]]));
  }
  assert.equal(enabledCount(applySelection(model, red)!), 1);
  assert.equal(applySelection(model, red)?.combos[0].costCents, 720);
  assert.equal(applySelection(model, red)?.combos[0].priceCents, 1888);
  const groups = [{ id: "one", name: "One", choice: red }, { id: "two", name: "Two", choice: ivory }];
  assert.equal(resolveSelection(undefined, groups).conflict, true);
  assert.deepEqual(resolveSelection(undefined, [...groups].reverse()), { conflict: true, choice: undefined });
  assert.deepEqual(resolveSelection([], groups).choice, []);
  assert.deepEqual(resolveSelection(red, groups).choice, red);
  assert.equal(resolveSelection(undefined, groups.map(g => ({ ...g, choice: red }))).conflict, false);
});

test("Generate Listing scopes linked profiles to active groups and the chosen shop, rejects unresolved and stale settings", async () => {
  const scratch = await createScratchDb();
  const previous = { ...process.env };
  process.env.DATABASE_URL = scratch.url;
  try {
    const { platformPrisma: db } = await import("@/lib/db");
    const { shopVariationSettings } = await import("./variation-service");
    const { createDrafts } = await import("@/lib/mockup/create-drafts");
    const { getProfile } = await import("@/lib/repositories/profiles");
    const { getBusinessScope } = await import("@/lib/business-scope");
    const { invalidateShopData } = await import("@/lib/scoped-data");
    const workspaceId = "owner", profileId = "shared", home = "scratch-shop";
    const next = { id: "second", etsyShopId: "999", name: "Second", source: "managed" };
    await seedBusinessScope();
    await db.authWorkspaceShop.create({ data: { workspaceId, ...next } });
    await db.listingProfile.create({ data: {
      id: profileId, workspaceId, homeShopId: home, price: 1200, name: "Shirt", description: "Artwork", variationsJson: JSON.stringify(model),
    } });
    await db.section.create({ data: { id: "folder", workspaceId, homeShopId: next.id, code: "ART", name: "Prints" } });
    await db.sku.create({ data: {
      workspaceId, id: "ready", sectionId: "folder", code: "ART-0001", number: 1, displayName: "Art", status: "ready",
    } });
    await db.skuDesign.create({ data: { workspaceId, skuId: "ready", number: 1 } });
    for (const id of ["g1", "g2"]) {
      await db.shopGroup.create({ data: { workspaceId, id, name: id, shopIds: JSON.stringify([next.id]) } });
      await db.resourceGrant.create({ data: { workspaceId, resourceId: profileId, kind: "ListingProfile", target: "group:" + id } });
    }
    await inBusinessScope(async () => {
      for (const [group, choice] of [["g1", red], ["g2", ivory]] as const) {
        const { revision } = await shopVariationSettings(profileId, home);
        const form = new FormData();
        form.set("source", "group");
        form.set("revision", revision);
        form.set("group", group);
        form.set("confirm", "yes");
        choice.forEach((axis, i) => axis.values.forEach(value => form.append("axis:" + i, value)));
        await shopVariationSettings(profileId, home, form);
      }
    });
    await inBusinessScope(async () => {
      const scope = await getBusinessScope();
      scope.grants = { ListingProfile: [profileId] };
      const generate = () => createDrafts({ skuIds: ["ready"], profileIds: [profileId] });
      assert.ok((await getProfile(profileId))?.shopChoiceRequired);
      await assert.rejects(generate(), /variations/i);
      assert.equal(await db.listing.count(), 0);
      const { revision } = await shopVariationSettings(profileId, next.id);
      const form = new FormData();
      form.set("revision", revision);
      form.set("source", "group");
      form.set("group", "g1");
      form.set("clear", "yes");
      form.set("confirm", "yes");
      await assert.rejects(shopVariationSettings(profileId, next.id, form));
      form.set("source", "copy:g1");
      await assert.rejects(shopVariationSettings(profileId, home, form));
      await shopVariationSettings(profileId, next.id, form);
      await assert.rejects(shopVariationSettings(profileId, next.id, form));
      invalidateShopData(scope);
      const effective = await getProfile(profileId);
      assert.deepEqual(effective?.colors.map(c => c.value), ["Red"]);
      assert.equal((await generate()).created, 1);
      const draft = await db.listing.findFirstOrThrow({ where: { workspaceId, shopRecordId: next.id }, include: { variations: true } });
      assert.deepEqual(draft.variations.map(v => v.value).sort(), ["Classic", "M", "Red"]);
      assert.equal(draft.price, 1888);
    }, next);
    await inBusinessScope(async () => {
      assert.equal((await getProfile(profileId))?.colors.length, 2);
      assert.equal((await getProfile(profileId))?.shopChoiceRequired, undefined);
    });
    await db.$disconnect();
  } finally {
    scratch.cleanup();
    if (previous.DATABASE_URL === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous.DATABASE_URL;
  }
});
