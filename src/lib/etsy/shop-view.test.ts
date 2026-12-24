import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { NextRequest } from "next/server";
import { createScratchDb } from "../../test-support/scratch-db";
let lib: typeof import("./shop-view");
let scratch: Awaited<ReturnType<typeof createScratchDb>>;
before(async()=>{ scratch=await createScratchDb(); process.env.DATABASE_URL=scratch.url; process.env.SESSION_SECRET="shop-view-fixture-secret".repeat(3); process.env.AUTH_EMAIL_OTP_REQUIRED="1"; lib=await import("./shop-view"); });
after(async()=>{ const {prisma}=await import("@/lib/db"); await prisma.$disconnect(); scratch.cleanup(); });

const primary={id:"legacy:100",source:"legacy",archivedAt:null};
const managed={id:"second",source:"managed",archivedAt:null};
test("explicit all and second shop never fall back to primary",()=>{
  const {resolveShopView,ALL_SHOPS}=lib;
  const shops=[primary,managed];
  assert.deepEqual(resolveShopView(shops,undefined,true),{selectedId:primary.id,legacyBusiness:true});
  assert.deepEqual(resolveShopView(shops,ALL_SHOPS,true),{selectedId:ALL_SHOPS,legacyBusiness:false});
  assert.deepEqual(resolveShopView(shops,managed.id,true),{selectedId:managed.id,legacyBusiness:false});
  assert.deepEqual(resolveShopView(shops,primary.id,true),{selectedId:primary.id,legacyBusiness:true});
  assert.deepEqual(resolveShopView(shops,"foreign",true),{selectedId:ALL_SHOPS,legacyBusiness:false});
  assert.deepEqual(resolveShopView([primary,{...managed,archivedAt:new Date()}],managed.id,true),{selectedId:ALL_SHOPS,legacyBusiness:false});
  assert.equal(resolveShopView([primary],primary.id,false).legacyBusiness,false);
  assert.deepEqual(resolveShopView([],undefined,true),{selectedId:null,legacyBusiness:true});
});

test("request scope is session-bound, persists across routes, and blocks legacy reads and posts",async()=>{
  const {encodeShopView,decodeShopView,SHOP_VIEW_COOKIE,ALL_SHOPS}=lib;
  const { prisma }=await import("@/lib/db");
  const { issueSession, verifyDatabaseSession }=await import("@/lib/auth/store");
  const { SESSION_COOKIE }=await import("@/lib/session-token");
  const { proxy }=await import("../../proxy");
  try {
    await prisma.authAccount.create({data:{id:"owner",email:"owner@example.test",passwordHash:"fixture",emailVerifiedAt:new Date()}});
    await prisma.authMembership.create({data:{accountId:"owner",workspaceId:"owner"}});
    for(const [id,etsyShopId,source] of [[primary.id,"100","legacy"],[managed.id,"200","managed"]]){
      await prisma.authWorkspaceShop.create({data:{id,workspaceId:"owner",etsyShopId,etsyUserId:"77",name:id,source}});
    }
    const token=(await issueSession({id:"owner",workspaceId:"owner",sessionVersion:1},"password"))!;
    const session=(await verifyDatabaseSession(token))!;
    const cookie=await encodeShopView(session,managed.id);
    const all=await encodeShopView(session,ALL_SHOPS);
    const legacy=await encodeShopView(session,primary.id);
    const foreign=await encodeShopView(session,"foreign-shop");
    const request=(path:string,scope:string|undefined,method="GET")=>new NextRequest("https://fixture.test"+path,{method,headers:{cookie:SESSION_COOKIE+"="+token+(scope===undefined?"":"; "+SHOP_VIEW_COOKIE+"="+scope)}});
    assert.equal(await decodeShopView(session,cookie),managed.id);
    assert.equal(await decodeShopView({...session,tokenHash:"another-session"},cookie),ALL_SHOPS);
    assert.equal(await decodeShopView(session,cookie+"tampered"),ALL_SHOPS);
    for(const scope of [cookie,all,foreign]){
      for(const path of ["/shops","/shops?view=manage","/account","/settings/account","/settings/shops","/workspace","/","/listings","/sales","/settings"]){
        assert.equal((await proxy(request(path,scope))).headers.get("x-middleware-next"),"1",path);
      }
      for(const path of ["/catalog","/designs","/new-product"]){
        assert.equal((await proxy(request(path,scope))).headers.get("location"),"https://fixture.test/shops?unavailable=1",path);
      }
      assert.equal((await proxy(request("/api/bulk/export",scope))).status,403);
      assert.equal((await proxy(request("/catalog",scope,"POST"))).status,307);
    }
    assert.equal((await proxy(request("/catalog",legacy))).headers.get("x-middleware-next"),"1");
    assert.equal((await proxy(request("/settings",undefined))).headers.get("x-middleware-next"),"1");
    await prisma.authWorkspaceShop.update({where:{id:managed.id},data:{archivedAt:new Date()}});
    const {readShopState}=await import("./shop-view");
    assert.deepEqual((await readShopState(session,cookie)).view,{selectedId:ALL_SHOPS,legacyBusiness:false});
    assert.equal((await proxy(request("/catalog",cookie))).headers.get("location"),"https://fixture.test/shops?unavailable=1");
  } finally { /* shared test cleanup */ }
});
