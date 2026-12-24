import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyMigrations, createScratchDb } from "../../test-support/scratch-db";
import { WORKSPACE_ETSY_SHOP_KEY } from "../workspace";

const migration = "20270110000000_workspace_shops";
const previous = "20270109000000_account_names";

test("shop registry migration preserves old credentials and business records; backfills only trusted metadata", async () => {
  const scratch = await createScratchDb({ upTo: previous });
  try {
    await scratch.client.execute({ sql: "INSERT INTO EtsyConnection(id,shopId,shopName,userId,accessToken,refreshToken,expiresAt,scopes,updatedAt) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP,?,CURRENT_TIMESTAMP)",
      args: ["default","100","Legacy shop","77","encrypted-access","encrypted-refresh","listings_r"] });
    await scratch.client.execute({ sql: "INSERT INTO Setting(key,value,updatedAt) VALUES(?,?,CURRENT_TIMESTAMP)", args: [WORKSPACE_ETSY_SHOP_KEY,"100"] });
    const before = (await scratch.client.execute("SELECT * FROM EtsyConnection")).rows;
    await applyMigrations(scratch.client,[migration]);
    assert.deepEqual((await scratch.client.execute("SELECT * FROM EtsyConnection")).rows,before);
    const row = (await scratch.client.execute("SELECT workspaceId,etsyShopId,source,archivedAt FROM AuthWorkspaceShop")).rows[0];
    assert.equal(row.workspaceId,"owner"); assert.equal(row.etsyShopId,"100"); assert.equal(row.source,"legacy"); assert.equal(row.archivedAt,null);
    assert.equal((await scratch.client.execute("SELECT COUNT(*) n FROM AuthWorkspaceShopCredential")).rows[0].n,0);
  } finally { scratch.cleanup(); }
});

test("disconnected known shop is archived; conflicting legacy identities are not guessed", async () => {
  for (const conflict of [false,true]) {
    const scratch = await createScratchDb({ upTo: previous });
    try {
      await scratch.client.execute({ sql: "INSERT INTO Setting(key,value,updatedAt) VALUES(?,?,CURRENT_TIMESTAMP)", args: [WORKSPACE_ETSY_SHOP_KEY,"100"] });
      if (conflict) await scratch.client.execute({ sql: "INSERT INTO EtsyConnection(id,shopId,accessToken,refreshToken,expiresAt,scopes,updatedAt) VALUES(?,?,?,?,CURRENT_TIMESTAMP,?,CURRENT_TIMESTAMP)", args: ["default","200","a","r","listings_r"] });
      await applyMigrations(scratch.client,[migration]);
      const rows = (await scratch.client.execute("SELECT etsyShopId,archivedAt FROM AuthWorkspaceShop")).rows;
      if (conflict) assert.equal(rows.length,0);
      else { assert.equal(rows.length,1); assert.equal(rows[0].etsyShopId,"100"); assert.ok(rows[0].archivedAt); }
    } finally { scratch.cleanup(); }
  }
});

test("managed shops are tenant-scoped, archive preserves identity, credentials encrypted and refresh guarded", async () => {
  const scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  process.env.SESSION_SECRET = "workspace-shop-test-secret".repeat(3);
  process.env.AUTH_EMAIL_OTP_REQUIRED = "1";
  const { prisma } = await import("@/lib/db");
  const { listWorkspaceShops, storeVerifiedShop, archiveWorkspaceShop, makeManagedShopTokenStore } = await import("./shop-registry");
  const { collectBackup } = await import("@/lib/backup/service");
  const {readManagedSettings,writeManagedSettings}=await import("./shop-settings");
  const {getListingDefaults,listingDefaultsEntries,getCostDefaults,getFeeConfig}=await import("@/lib/settings");
  const code = (value: string) => (err: unknown) => err instanceof Error && err.name === "ShopAccessError" && err.message === value;
  const tokens = (suffix: string) => ({ accessToken: "access-"+suffix, refreshToken: "refresh-"+suffix, expiresAt: new Date(Date.now()+3600_000) });
  const identity = (etsyShopId: string, suffix: string) => ({ etsyShopId, etsyUserId: "77", name: "Fixture "+etsyShopId, tokens: tokens(suffix), scopes: "listings_r" });
  try {
    async function createPrincipal(accountId: string, workspaceId: string, verified = true) {
      await prisma.authAccount.create({data:{id:accountId,email:accountId+"@example.test",passwordHash:"fixture",emailVerifiedAt:verified?new Date():null}});
      if (workspaceId !== "owner") await prisma.authWorkspace.create({data:{id:workspaceId,name:"Fixture workspace"}});
      await prisma.authMembership.create({data:{accountId,workspaceId}});
      const tokenHash = "session-"+accountId;
      await prisma.authSession.create({data:{tokenHash,accountId,workspaceId,accountVersion:1,method:"password",expiresAt:new Date(Date.now()+3600_000)}});
      return {accountId,workspaceId,tokenHash,version:1};
    }
    const a=await createPrincipal("person-a","workspace-a");
    const b=await createPrincipal("person-b","workspace-b");
    const owner=await createPrincipal("owner","owner");
    const noVerification=await createPrincipal("person-c","workspace-c",false);
    const sa=await storeVerifiedShop(a,identity("101","a"));
    const sa2=await storeVerifiedShop(a,identity("102","a2"));
    const sb=await storeVerifiedShop(b,identity("201","b"));
    assert.equal((await listWorkspaceShops(a)).length,2);
    assert.deepEqual((await listWorkspaceShops(b)).map(x=>x.id),[sb.id]);
    assert.deepEqual(await listWorkspaceShops(owner),[]);
    assert.ok(!("accessToken" in sa));
    const { withJobScope } = await import("../business-scope");
    const base=await withJobScope("owner",null,()=>getListingDefaults());
    await writeManagedSettings(a,sa.id,listingDefaultsEntries({...base,shippingProfileId:"301",productionPartnerIds:["501"]}));
    await writeManagedSettings(a,sa2.id,listingDefaultsEntries({...base,shippingProfileId:"302",productionPartnerIds:["502"]}));
    await writeManagedSettings(a,sa.id,listingDefaultsEntries({...base,shippingProfileId:"999",productionPartnerIds:["503"]},"production"));
    const rows=await readManagedSettings(a,sa.id);
    assert.equal((await getListingDefaults(rows)).shippingProfileId,"301");
    assert.deepEqual((await getListingDefaults(rows)).productionPartnerIds,["503"]);
    assert.equal((await getListingDefaults(await readManagedSettings(a,sa2.id))).shippingProfileId,"302");
    assert.deepEqual(await withJobScope("owner",null,()=>getListingDefaults()),base);
    await writeManagedSettings(a,sa.id,[["fee_listing_cents","44"],["cost_defaults",JSON.stringify({print:9})]]);
    assert.equal((await getFeeConfig(await readManagedSettings(a,sa.id))).listingFeeCents,44);
    assert.equal((await getCostDefaults(await readManagedSettings(a,sa.id))).print,9);
    assert.notEqual((await getFeeConfig(await readManagedSettings(a,sa2.id))).listingFeeCents,44);
    await assert.rejects(readManagedSettings(b,sa.id),code("unavailable"));
    await assert.rejects(writeManagedSettings(b,sa.id,[["fee_listing_cents","99"]]),code("unavailable"));
    await assert.rejects(listWorkspaceShops({...a,workspaceId:b.workspaceId}),code("forbidden"));
    await assert.rejects(listWorkspaceShops(noVerification),code("forbidden"));
    await assert.rejects(storeVerifiedShop(b,identity("101","steal")),code("alreadyConnected"));
    await assert.rejects(archiveWorkspaceShop(b,sa.id),code("unavailable"));
    await assert.rejects(makeManagedShopTokenStore(b,sa.id).load(),code("unavailable"));
    const dbCredential=await prisma.authWorkspaceShopCredential.findUniqueOrThrow({where:{shopRecordId:sa.id}});
    assert.notEqual(dbCredential.accessToken,"access-a"); assert.ok(dbCredential.accessToken.startsWith("v1."));
    const mine=makeManagedShopTokenStore(a,sa.id);
    assert.equal((await mine.load()).accessToken,"access-a");
    const stale=makeManagedShopTokenStore(a,sa.id); await stale.load();
    await mine.save(tokens("renew"));
    await assert.rejects(stale.save(tokens("stale")),code("connectionChanged"));
    assert.equal((await mine.load()).accessToken,"access-renew");
    // A copied encrypted token must fail its per-record binding.
    await prisma.authWorkspaceShopCredential.update({ where:{shopRecordId:sa2.id}, data:{accessToken:dbCredential.accessToken} });
    await assert.rejects(makeManagedShopTokenStore(a,sa2.id).load(),code("connectionChanged"));
    await storeVerifiedShop(a,identity("102","a2-restored"));
    const archived=await archiveWorkspaceShop(a,sa.id); assert.ok(archived.archivedAt);
    assert.equal(await prisma.authWorkspaceShopCredential.count({where:{shopRecordId:sa.id}}),0);
    await assert.rejects(readManagedSettings(a,sa.id),code("unavailable"));
    await assert.rejects(writeManagedSettings(a,sa.id,[["fee_listing_cents","99"]]),code("unavailable"));
    await assert.rejects(mine.save(tokens("after-archive")),code("connectionChanged"));
    const reconnected=await storeVerifiedShop(a,identity("101","reconnected"));
    assert.equal(reconnected.id,sa.id); assert.equal(reconnected.archivedAt,null);
    assert.equal((await getListingDefaults(await readManagedSettings(a,sa.id))).shippingProfileId,"301");
    assert.equal((await makeManagedShopTokenStore(a,sa.id).load()).accessToken,"access-reconnected");
    const backup=await withJobScope("owner",null,()=>collectBackup());
    assert.deepEqual(backup.tables.AuthWorkspaceShopSetting.rows, []);
    assert.deepEqual(backup.scope.shops, []);
    assert.ok(!("AuthWorkspaceShop" in backup.tables)); assert.ok(!("AuthWorkspaceShopCredential" in backup.tables));
    await prisma.authSession.delete({where:{tokenHash:a.tokenHash}});
    await assert.rejects(listWorkspaceShops(a),code("forbidden"));
    await assert.rejects(readManagedSettings(a,sa.id),code("forbidden"));
    await assert.rejects(makeManagedShopTokenStore(a,sa.id).load(),code("forbidden"));
  } finally { await prisma.$disconnect(); scratch.cleanup(); }
});
