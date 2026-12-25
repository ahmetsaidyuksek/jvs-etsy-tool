import "../../test-support/server-only-stub";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createScratchDb } from "../../test-support/scratch-db";

test("Drive inventory excludes ambiguous links, archived or missing shops, unsafe names and other workspaces", async () => {
  const scratch = await createScratchDb();
  const previous = { DATABASE_URL: process.env.DATABASE_URL, VERCEL_ENV: process.env.VERCEL_ENV };
  try {
    process.env.DATABASE_URL = scratch.url;
    delete process.env.VERCEL_ENV;
    const { platformPrisma: db } = await import("../db");
    const { migrationItems } = await import("./migration-items");
    const workspaceId = "fixture";
    const homeShopId = "shop-1";
    const home = { workspaceId, homeShopId };
    await db.authWorkspace.create({ data: { id: workspaceId, name: "Fixture" } });
    await db.authWorkspace.create({ data: { id: "other", name: "Other" } });
    await db.authWorkspaceShop.createMany({ data: [
      { id: homeShopId, workspaceId, etsyShopId: "one" },
      { id: "retired", workspaceId, etsyShopId: "two", archivedAt: new Date() },
    ] });
    await db.section.createMany({ data: [
      { ...home, name: "Autumn", code: "AA", driveFolderId: "folder-autumn" },
      { ...home, name: "Duplicate", code: "BB", driveFolderId: "folder-duplicate" },
      { ...home, name: "From Etsy", code: "CC", origin: "imported", driveFolderId: "folder-inbound" },
      { ...home, name: "Missing home", code: "DD", homeShopId: "", driveFolderId: "folder-unassigned" },
      { ...home, name: "Other", code: "EE", workspaceId: "other", driveFolderId: "folder-other" },
      { ...home, name: "../bad", code: "FF", driveFolderId: "folder-malformed" },
    ] });
    const profile = { ...home, description: "", price: 100 };
    await db.listingProfile.createMany({ data: [
      { ...profile, name: "Profile", driveFolderId: "folder-profile" },
      { ...profile, name: "Retired", homeShopId: "retired", driveFolderId: "folder-duplicate" },
      { ...profile, name: "Expired", homeShopId: "retired", driveFolderId: "folder-archived" },
    ] });
    const color = await db.mockupColor.create({ data: { workspaceId, name: "Color" } });
    const file = { workspaceId, mimeType: "image/png", sizeBytes: 10, status: "uploaded" };
    await db.libraryMockup.create({ data: {
      ...file, homeShopId, colorId: color.id, rank: 1, fileName: "black.png", driveFileId: "file-mockup",
    } });
    const category = await db.catalogCategory.create({ data: { workspaceId, name: "Shirts" } });
    const brand = await db.catalogBrand.create({ data: { workspaceId, name: "Tee", categoryId: category.id } });
    const model = await db.catalogModel.create({ data: { workspaceId, name: "Sample", brandId: brand.id } });
    const image = { ...file, modelId: model.id, title: "Chart", fileName: "chart.png" };
    await db.modelMedia.createMany({ data: [
      { ...image, source: "chart", driveFileId: "file-shared" },
      { ...image, source: "external", driveFileId: "file-external" },
      { ...image, status: "failed", driveFileId: "file-incomplete" },
    ] });
    assert.deepEqual(await migrationItems(workspaceId), [
      { id: "file-mockup", name: "black.png", shopId: homeShopId, feature: "Mockups", folder: false },
      { id: "file-shared", name: "chart.png", shopId: null, feature: "Catalog Images", folder: false },
      { id: "folder-autumn", name: "Autumn", shopId: homeShopId, feature: "Designs", folder: true },
      { id: "folder-profile", name: "Profile", shopId: homeShopId, feature: "Profiles", folder: true },
    ]);
  } finally {
    scratch.cleanup();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
