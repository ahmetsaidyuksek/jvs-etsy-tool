import "../test-support/server-only-stub";
import {test} from "node:test";
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {createScratchDb} from "../test-support/scratch-db";
import {directoryPage,pageSize,sharedDirectoryPage} from "./shop-directory";

test("search across assigned workspaces uses stable slices and returns only switcher fields",()=>{
  const assigned=Array.from({length:2011},(_,i)=>({
    shopRecordId:"store-"+i,name:"İzmir "+i,workspace:i%2 ? "Studio" : "NORTH",
    roleName:i===0 ? null : "Designer",
    workspaceId:"foreign-hidden",keys:["private"],expiresAt:new Date(),isAdmin:false,
  }));
  const query={page:0,term:"  izmir "};
  const first=sharedDirectoryPage(assigned,query);
  assert.equal(first.total,assigned.length);
  assert.equal(first.shops.length,pageSize);
  assert.equal(first.more,true);
  assert.deepEqual(first.shops[0],{id:"store-0",name:"İzmir 0",workspace:"NORTH",role:null});
  const pages=Array.from({length:Math.ceil(first.total/pageSize)},(_,page)=>sharedDirectoryPage(assigned,{...query,page}));
  assert.equal(pages.at(-1)?.more,false);
  assert.deepEqual(pages.flatMap(p=>p.shops.map(s=>s.id)),assigned.map(a=>a.shopRecordId));
  assert.deepEqual(sharedDirectoryPage(assigned,{term:"NORTH",page:1}).shops.map(s=>s.id),
    assigned.filter(a=>a.workspace==="NORTH").slice(pageSize,2*pageSize).map(a=>a.shopRecordId));
  assert.equal(sharedDirectoryPage(assigned,{term:"designer",page:0}).total,assigned.length-1);
  assert.deepEqual(sharedDirectoryPage(assigned,{term:"foreign-hidden",page:0}),{total:0,more:false,shops:[]});
  assert.deepEqual(sharedDirectoryPage(assigned,{term:"",page:100000}).shops,[]);
  assert.doesNotMatch(JSON.stringify(first),/private|keys|workspaceId|expiresAt|isAdmin/);
  assert.equal(directoryPage([{id:"personal",name:"İzmir",etsyShopId:"5"}],[],{...query,group:null,favorites:[]}).total,1);
});

test("directory POST isolates private groups and assigned shops; access is checked on every request",async ctx=>{
  const scratch=await createScratchDb();
  const previous={DATABASE_URL:process.env.DATABASE_URL,SESSION_SECRET:process.env.SESSION_SECRET,VERCEL_ENV:process.env.VERCEL_ENV};
  process.env.DATABASE_URL=scratch.url;
  process.env.SESSION_SECRET="local-directory-session".repeat(3);
  process.env.VERCEL_ENV="development";
  try{
    const {platformPrisma:db}=await import("./db");
    const {issueSession}=await import("./auth/store");
    const {SESSION_COOKIE}=await import("./session-token");
    const accountId="guest";
    const workspaceId="home";
    await db.authAccount.create({data:{id:accountId,email:"guest@example.test",passwordHash:"unused",emailVerifiedAt:new Date()}});
    for(const id of [workspaceId,"supplier","other-team"]){
      await db.authWorkspace.create({data:{id,name:id==="supplier"?"Team workshop":id}});
      await db.authMembership.create({data:{accountId,workspaceId:id,role:id===workspaceId?"owner":"member"}});
    }
    const token=await issueSession({id:accountId,workspaceId,sessionVersion:1},"password",new Date());
    assert.ok(token);
    const nextHeaders=createRequire(__filename)("next/headers");
    ctx.mock.method(nextHeaders,"cookies",async()=>new Map([[SESSION_COOKIE,{value:token}]]));
    const {POST}=await import("../app/api/shops/directory/route");
    const request=(body:unknown)=>POST(new Request("https://example.test/api/shops/directory",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
    }));
    for(const [id,home] of [["mine",workspaceId],["permitted","supplier"],["expired","supplier"],["archived","supplier"],
      ["unassigned","supplier"],["suspended","other-team"],["wrong-workspace","other-team"]]){
      await db.authWorkspaceShop.create({data:{
        id,workspaceId:home,name:id,etsyShopId:"fixture-"+id,archivedAt:id==="archived"?new Date():null,
      }});
      if(id==="mine" || id==="unassigned")continue;
      await db.teamAssignment.create({data:{
        accountId,workspaceId:id==="wrong-workspace" ? "supplier" : home,shopRecordId:id,
        fixedRole:"fixed:designer",overrides:"{}",expiresAt:id==="expired" ? new Date(0) : null,
      }});
    }
    await db.authMembership.updateMany({where:{workspaceId:"other-team",accountId},data:{suspendedAt:new Date()}});
    await db.shopGroup.create({data:{workspaceId,name:"Private pins",shopIds:'["mine"]'}});
    await db.shopGroup.create({data:{workspaceId:"supplier",name:"Foreign group",shopIds:'["permitted"]'}});
    const shared={mode:"shared",term:"",page:0};
    const response=await request(shared);
    assert.equal(response.status,200);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    assert.deepEqual(await response.json(),{
      shops:[{id:"permitted",name:"permitted",role:"Designer",workspace:"Team workshop"}],total:1,more:false,
    });
    const personal=await (await request({term:"",group:null,page:0,favorites:["mine","permitted"]})).json();
    assert.deepEqual(personal.pinned.map((row:{id:string})=>row.id),["mine"]);
    assert.deepEqual(personal.groups.map((row:{name:string})=>row.name),["Private pins"]);
    assert.doesNotMatch(JSON.stringify(personal),/permitted|supplier|Foreign/);
    for(const bad of [{mode:"all"},{workspaceId:"supplier"},{favorites:["permitted"]},{group:"foreign"},
      {page:-1},{page:1.25},{page:"3"},{page:100001},{term:"x".repeat(101)}]){
      assert.equal((await request({...shared,...bad})).status,400);
    }
    await db.teamAssignment.deleteMany({where:{accountId,shopRecordId:"permitted"}});
    assert.deepEqual(await (await request(shared)).json(),{shops:[],total:0,more:false});
  }finally{
    scratch.cleanup();
    for(const [k,v] of Object.entries(previous)){
      if(v===undefined)delete process.env[k];
      else process.env[k]=v;
    }
  }
});
