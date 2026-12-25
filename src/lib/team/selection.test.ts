import "../../test-support/server-only-stub";
import {test} from "node:test";
import assert from "node:assert/strict";
import {NextRequest} from "next/server";
import {randomBytes} from "node:crypto";
import {createScratchDb} from "../../test-support/scratch-db";
import {sharedRoutes} from "./navigation";
import {fixedRoles} from "./roles";
import {effectivePermissions} from "./permissions";

test("each shared job has an explicit route list including custom permission combinations",()=>{
  for(const role of fixedRoles){
    const paths=sharedRoutes(effectivePermissions(role.permissions,"{}"),role.name==="Admin");
    assert.ok(paths.includes("/"));
    assert.equal(paths.includes("/team"),role.name==="Admin");
    assert.equal(paths.includes("/new-product"),["Admin","Listing"].includes(role.name));
    assert.equal(paths.includes("/sales"),["Sales","Admin","Finance"].includes(role.name));
    assert.equal(paths.includes("/mockup-templates"),["Designer","Admin","Listing"].includes(role.name));
    assert.ok(!paths.includes("/shops")&&!paths.includes("/assigned"));
  }
  assert.deepEqual(sharedRoutes(["profiles.create","sales.count"],false),["/","/sales","/profiles"]);
});

test("signed selection checks the account, workspace, role, archive and session on reads, writes and stale tabs",async()=>{
  const scratch=await createScratchDb();
  const old={...process.env};
  const env={DATABASE_URL:scratch.url,SESSION_SECRET:randomBytes(40).toString("hex"),AUTH_MFA_REQUIRED:"1",VERCEL_ENV:"development"};
  Object.assign(process.env,env);
  const {platformPrisma:db}=await import("../db");
  try{
    const {issueSession,verifyDatabaseSession}=await import("../auth/store");
    const {SESSION_COOKIE}=await import("../session-token");
    const {SHOP_VIEW_COOKIE,encodeShopView,readShopState,mutationScope}=await import("../etsy/shop-view");
    const {requireSelectedGrant}=await import("./selection");
    const {proxy}=await import("../../proxy");
    const accountId="member",workspaceId="mine";
    await db.authWorkspace.createMany({data:[{id:workspaceId,name:"Private"},{id:"host",name:"Shared studio"}]});
    await db.authAccount.create({data:{id:accountId,email:"member@example.test",emailVerifiedAt:new Date(),passwordHash:"unused"}});
    await db.authMembership.createMany({data:[{accountId,workspaceId,role:"owner"},{accountId,workspaceId:"host",role:"member"}]});
    for(const id of ["own","first","second","unrelated"]){
      await db.authWorkspaceShop.create({data:{id,workspaceId:id==="own"?"mine":"host",etsyShopId:id,name:id}});
    }
    const member={accountId,workspaceId:"host"};
    await db.teamAssignment.createMany({data:["first","second"].map(shopRecordId=>({
      ...member,shopRecordId,fixedRole:shopRecordId==="first"?"fixed:designer":"fixed:sales",overrides:"{}",
    }))});
    const token=await issueSession({id:accountId,workspaceId,sessionVersion:1},"password",new Date());
    const session=await verifyDatabaseSession(token);
    assert.ok(session);
    const value=await encodeShopView(session,"shared:first");
    const state=await readShopState(session,value);
    assert.deepEqual(state.shops.map(s=>s.id),["own"]);
    assert.equal(state.view.shared?.roleName,"Designer");
    assert.equal(state.view.legacyBusiness,false);
    assert.equal(requireSelectedGrant(state.view,"first").workspaceId,"host");
    assert.throws(()=>requireSelectedGrant(state.view,"second"));
    for(const key of ["all","own","unrelated","shared:unrelated","shared:own","shared:"]){
      const view=(await readShopState(session,await encodeShopView(session,key))).view;
      assert.ok(!view.shared);
      assert.throws(()=>requireSelectedGrant(view,"first"));
    }
    const request=(path:string,method="GET",scope?:string)=>proxy(new NextRequest("https://example.test"+path,{
      method,headers:{cookie:SESSION_COOKIE+"="+token+"; "+SHOP_VIEW_COOKIE+"="+value,...(scope?{"x-jvs-scope":scope}:{})},
    }));
    const scope=mutationScope(session,state.view);
    for(const path of ["/","/designs","/mockup-templates","/catalog","/activity","/account","/workspace"]){
      assert.equal((await request(path)).headers.get("x-middleware-next"),"1",path);
    }
    for(const path of ["/sales","/listings","/settings","/team","/trash","/profiles/new","/designs/forged","/library"]){
      assert.equal((await request(path)).status,307,path);
      assert.equal((await request(path,"POST",scope)).status,403,path);
    }
    assert.equal((await request("/api/bulk/export")).status,403);
    assert.equal((await request("/designs","POST",scope)).status,200);
    const other=(await readShopState(session,await encodeShopView(session,"shared:second"))).view;
    assert.equal((await request("/designs","POST",mutationScope(session,other))).status,409);
    const where={...member,shopRecordId:"first"};
    await db.teamAssignment.updateMany({where,data:{fixedRole:"fixed:admin"}});
    assert.equal((await request("/team")).status,200);
    assert.equal((await request("/sales","POST",scope)).status,409);
    await db.authWorkspaceShop.update({where:{id:"first"},data:{archivedAt:new Date()}});
    assert.equal((await readShopState(session,value)).view.lostShared,true);
    await db.authWorkspaceShop.update({where:{id:"first"},data:{archivedAt:null}});
    await db.teamAssignment.updateMany({where,data:{expiresAt:new Date(0)}});
    assert.equal((await readShopState(session,value)).view.shared,undefined);
    await db.teamAssignment.deleteMany({where});
    assert.ok((await request("/")).headers.get("location")?.endsWith("/shops?unavailable=1"));
    assert.equal((await request("/designs","POST",scope)).status,409);
    assert.equal((await request("/shops")).status,200);
    await db.authSession.deleteMany({where:{accountId}});
    assert.equal((await request("/api/assigned/file")).status,401);
  }finally{
    await db.$disconnect();scratch.cleanup();
    for(const key of Object.keys(env)){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key]}
  }
});
