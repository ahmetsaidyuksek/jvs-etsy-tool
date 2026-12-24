import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { createScratchDb } from "../../test-support/scratch-db";
import { WORKSPACE_ETSY_SHOP_KEY } from "../workspace";

test("existing workspace binds only to its original Etsy shop, with no token or record loss", async () => {
  const scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  process.env.SESSION_SECRET = "local-test-secret-only-".repeat(3);
  // The fixture runs outside Next. Supply the owner request context only inside this test process.
  const req = createRequire(__filename);
  const scopePath = req.resolve("../business-scope");
  const original = req.cache[scopePath];
  const shop = { id: "legacy:100", source: "legacy", etsyShopId: "100", name: "Test shop" };
  req.cache[scopePath] = {
    id: scopePath, filename: scopePath, loaded: true,
    exports: { getBusinessScope: async () => ({
      workspaceId: "owner", accountId: "owner", session: { legacyAccess: true },
      shopRecordId: shop.id, shop, system: false, allShops: false, activeIds: [shop.id],
    }) },
  } as unknown as NodeJS.Module;
  const { prisma } = await import("@/lib/db");
  const { saveConnection, deleteConnection, getEtsy, getConnectionStatus, makeDbTokenStore } = await import("./index");
  const { boundShopId } = await import("./workspace-shop");
  const { encrypt } = await import("@/lib/crypto");
  const tokens = (suffix: string) => ({ accessToken: "fake-access-" + suffix, refreshToken: "fake-refresh-" + suffix, expiresAt: new Date(Date.now() + 3600_000) });
  const connection = (shopId: string | null, suffix = "one") => ({ tokens: tokens(suffix), shopId, shopName: "Test shop", userId: "77" });
  const assertCode = (code: string) => (err: unknown) => err instanceof Error && err.name === "WorkspaceShopError" && err.message === code;
  try {
    await saveConnection(connection("100"));
    assert.equal(await boundShopId(), "100");
    assert.equal((await getConnectionStatus()).boundShopId, "100");
    await assert.rejects(saveConnection(connection("200")), assertCode("shopMismatch"));
    assert.equal((await makeDbTokenStore("100", "77").load()).accessToken, "fake-access-one");
    await assert.rejects(makeDbTokenStore("200", "77").load(), assertCode("connectionChanged"));
    const stale = makeDbTokenStore("100", "77");
    await stale.load();
    await saveConnection(connection("100", "new"));
    await assert.rejects(stale.save(tokens("stale")), assertCode("connectionChanged"));
    assert.equal((await makeDbTokenStore("100", "77").load()).accessToken, "fake-access-new");
    const before = await prisma.listing.create({ data: { title: "Old draft", description: "d", price: 999, etsyListingId: "123", origin: "imported" } });
    await deleteConnection();
    assert.equal(await boundShopId(), "100");
    assert.equal((await getConnectionStatus()).connected, false);
    await assert.rejects(saveConnection(connection("200")), assertCode("shopMismatch"));
    await saveConnection(connection("100", "again"));
    assert.deepEqual(await prisma.listing.findUnique({ where: { id: before.id } }), before);
    await deleteConnection();

    // Legacy installations without a known shop must not guess the owner.
    await prisma.setting.delete({ where: { key: WORKSPACE_ETSY_SHOP_KEY } });
    await assert.rejects(saveConnection(connection("200")), assertCode("shopUnknown"));
    assert.equal(await prisma.etsyConnection.count(), 0);
    // Existing verified connection is a migration-free source of shop identity.
    const old = tokens("legacy");
    await prisma.etsyConnection.create({ data: { id: "default", shopId: "100", userId: "77", accessToken: encrypt(old.accessToken), refreshToken: encrypt(old.refreshToken), expiresAt: old.expiresAt, scopes: "listings_r" } });
    await assert.rejects(saveConnection(connection("200")), assertCode("shopMismatch"));
    await getEtsy(); // Factory only, no Etsy network call.
    assert.equal(await boundShopId(), "100");
    const valid = makeDbTokenStore("100", "77");
    await valid.load();
    await valid.save(tokens("refreshed"));
    assert.equal((await valid.load()).accessToken, "fake-access-refreshed");
    await deleteConnection();
    await assert.rejects(valid.save(tokens("after-disconnect")), assertCode("connectionChanged"));
    assert.equal(await prisma.etsyConnection.count(), 0);
  } finally {
    await prisma.$disconnect();
    if (original) req.cache[scopePath] = original;
    else delete req.cache[scopePath];
    scratch.cleanup();
  }
});
