import "../../test-support/server-only-stub";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createScratchDb } from "../../test-support/scratch-db";

test("dashboard coalesces authorized summaries, isolates sessions and periods, and retries failures", async () => {
  const scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  process.env.SESSION_SECRET = "dashboard-local-fixture".repeat(3);
  process.env.AUTH_EMAIL_OTP_REQUIRED = "1";
  process.env.ETSY_API_KEY = "fixture-key";
  process.env.ETSY_SHARED_SECRET = "fixture-secret";
  const { platformPrisma: db } = await import("@/lib/db");
  const { issueSession, verifyDatabaseSession } = await import("@/lib/auth/store");
  const { storeVerifiedShop, archiveWorkspaceShop } = await import("./shop-registry");
  const { loadDashboardMetrics } = await import("./dashboard-cache");
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  try {
    const id = "dash-a";
    await db.authAccount.create({data:{id,email:id+"@example.test",passwordHash:"fixture",emailVerifiedAt:new Date()}});
    await db.authWorkspace.create({data:{id,name:id}});
    await db.authMembership.create({data:{accountId:id,workspaceId:id}});
    const login = async () => (await verifyDatabaseSession(await issueSession({id,workspaceId:id,sessionVersion:1},"password")))!;
    const session = await login();
    const shop = await storeVerifiedShop(session, {
      etsyShopId:"101", etsyUserId:"77", name:"Fixture",
      tokens:{accessToken:"fake-access",refreshToken:"fake-refresh",expiresAt:new Date(Date.now()+3600000)},
      scopes:"listings_r transactions_r",
    });
    const range = {from:"2025-01-01",to:"2025-01-07",preset:"7"};
    let requests = 0;
    let failure = "";
    globalThis.fetch = async input => {
      const url = new URL(String(input));
      assert.equal(url.hostname, "api.etsy.com");
      requests++;
      const endpoint = url.pathname.split("/").at(-1);
      if (endpoint === failure) return new Response("denied", {status:403});
      if (endpoint === "101") return Response.json({shop_id:101,shop_name:"Fixture",currency_code:"USD",listing_active_count:12});
      if (endpoint === "listings") {
        assert.equal(url.searchParams.get("limit"),"1");
        assert.equal(url.searchParams.has("includes"),false);
        assert.notEqual(url.searchParams.get("state"),"active");
        return Response.json({count:2,results:[]});
      }
      assert.equal(endpoint,"receipts");
      return Response.json({count:failure==="partial"?1:0,results:[]});
    };
    const load = () => loadDashboardMetrics(session,[shop],range);
    const [first,second] = await Promise.all([load(),load()]);
    assert.equal(first[0].data?.totalListings,20);
    assert.deepEqual(second,first);
    assert.equal(requests,6);
    await load();
    assert.equal(requests,6);
    const other = {...range,from:"2024-12-01"};
    failure = "receipts";
    assert.equal((await loadDashboardMetrics(session,[shop],other))[0].data?.receipts,null);
    failure = "partial";
    assert.equal((await loadDashboardMetrics(session,[shop],other))[0].data?.receipts?.complete,false);
    failure = "";
    assert.equal((await loadDashboardMetrics(session,[shop],other))[0].data?.receipts?.complete,true);
    assert.equal(requests,9);
    const another = await login();
    await loadDashboardMetrics(another,[shop],range);
    assert.equal(requests,15);
    assert.equal((await loadDashboardMetrics({...session,workspaceId:"dash-b"},[shop],range))[0].data,null);
    assert.equal(requests,15);
    Date.now = () => originalNow()+31_000;
    failure = "101";
    assert.equal((await load())[0].data,null);
    failure = "";
    assert.equal((await load())[0].data?.totalListings,20);
    assert.equal(requests,22);
    Date.now = originalNow;
    await archiveWorkspaceShop(session,shop.id);
    assert.equal((await load())[0].data,null);
    assert.equal(requests,22);
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    await db.$disconnect();
    scratch.cleanup();
  }
});
