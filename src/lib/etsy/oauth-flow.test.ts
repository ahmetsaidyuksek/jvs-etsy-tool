import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import {test} from "node:test";
import { beginEtsyFlow, readEtsyFlow, validEtsyRedirect, verifiedEtsyIdentity } from "./oauth-flow";
import { isolatedAccountPath } from "@/lib/auth/policy";

test("Etsy OAuth state is session and workspace bound, encrypted, and rejects tampering",async()=>{
  process.env.SESSION_SECRET="etsy-oauth-fixture-secret".repeat(3);
  const a={accountId:"account-a",workspaceId:"workspace-a",tokenHash:"a".repeat(64),legacyAccess:false};
  const config={clientId:"fixture",redirectUri:"https://preview.example.test/api/etsy/callback",scopes:["shops_r","profile_r"]};
  const {url,encrypted}=await beginEtsyFlow(config,a,"managed","shops","123");
  const state=new URL(url).searchParams.get("state");
  assert.ok(url.includes("scope=shops_r%20profile_r"));
  assert.ok(!encrypted.includes(a.tokenHash)); assert.ok(!encrypted.includes(a.workspaceId));
  const valid=await readEtsyFlow(encrypted,state,a);
  assert.equal(valid?.expectedShopId,"123"); assert.equal(valid?.mode,"managed");
  assert.equal(await readEtsyFlow(encrypted,state,{...a,workspaceId:"other"}),null);
  assert.equal(await readEtsyFlow(encrypted,state,{...a,tokenHash:"b".repeat(64)}),null);
  assert.equal(await readEtsyFlow(encrypted,state,{...a,accountId:"other"}),null);
  assert.equal(await readEtsyFlow(encrypted,"z".repeat(43),a),null);
  assert.equal(await readEtsyFlow(encrypted+"foo",state,a),null);
  await assert.rejects(beginEtsyFlow(config,a,"legacy","settings",null));
  assert.equal(validEtsyRedirect(config.redirectUri,"https://preview.example.test"),true);
  assert.equal(validEtsyRedirect(config.redirectUri,"https://other.example.test"),false);
  assert.equal(validEtsyRedirect(config.redirectUri+"?evil=1","https://preview.example.test"),false);
});
test("verified identity cannot reconnect a different shop or Etsy owner",()=>{
  const me={user_id:42,shop_id:123},shop={shop_id:123,user_id:42,shop_name:"Fixture"};
  assert.deepEqual(verifiedEtsyIdentity(me,shop,"123"),{etsyShopId:"123",etsyUserId:"42",name:"Fixture"});
  assert.equal(verifiedEtsyIdentity(me,shop,"321"),null);
  assert.equal(verifiedEtsyIdentity(me,{...shop,user_id:99},null),null);
  assert.equal(verifiedEtsyIdentity(me,{...shop,shop_id:321},null),null);
});
test("isolated accounts can reach only the new scoped shop routes, not legacy data",()=>{
  for(const p of ["/shops","/settings/shops","/api/etsy/connect","/api/etsy/callback"])assert.equal(isolatedAccountPath(p),true);
  for(const p of ["/","/settings","/sales","/listings","/catalog","/api/etsy/connect/extra","/api/drive/file/secret"])assert.equal(isolatedAccountPath(p),false);
});
