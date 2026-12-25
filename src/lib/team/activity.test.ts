import "../../test-support/server-only-stub";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {createScratchDb, type ScratchDb} from "../../test-support/scratch-db";
import type {AuthSession} from "../auth/store";

let scratch:ScratchDb;
let db:typeof import("../db").platformPrisma;
let history:typeof import("./activity");
const previous = {DATABASE_URL:process.env.DATABASE_URL,VERCEL_ENV:process.env.VERCEL_ENV};
const workspaceId="business";
const owner={accountId:"manager",workspaceId,role:"owner",emailVerified:true,mfaVerifiedAt:new Date()} as AuthSession;
const archived="archived-store";
const actorId="member";
const shopRecordId="primary";
const day="2026-12-20";
const midnight=new Date(day+"T00:00:00.000Z");

before(async()=>{
  scratch=await createScratchDb();
  process.env.DATABASE_URL=scratch.url;
  process.env.VERCEL_ENV="development";
  db=(await import("../db")).platformPrisma;
  history=await import("./activity");
  for(const id of [workspaceId,"foreign"]){
    await db.authWorkspace.create({data:{id,name:id}});
  }
  for(const id of [owner.accountId,actorId,"unrelated"]){
    await db.authAccount.create({data:{id,email:id+"@example.test",passwordHash:"unused",emailVerifiedAt:new Date()}});
    await db.authMembership.create({data:{workspaceId:id==="unrelated"?"foreign":workspaceId,accountId:id,role:id===actorId?"member":"owner"}});
  }
  for(const id of [shopRecordId,archived,"outside"]){
    await db.authWorkspaceShop.create({data:{id,workspaceId:id==="outside"?"foreign":workspaceId,etsyShopId:id,archivedAt:id===archived?new Date():null}});
  }
  const event={workspaceId,actorId,shopRecordId,action:"designs.download",result:"ok",target:"assigned",createdAt:midnight};
  await db.teamEvent.createMany({data:Array.from({length:127},(_,i)=>({...event,id:"event-"+String(i).padStart(3,"0")}))});
  await db.teamEvent.createMany({data:[
    {...event,id:"earlier",createdAt:new Date(+midnight-1)},
    {...event,id:"end",createdAt:new Date(+midnight+86399999)},
    {...event,id:"next",createdAt:new Date(+midnight+86400000)},
    {...event,id:"other",actorId:owner.accountId,result:"failed",shopRecordId:archived,action:"invite"},
    {...event,id:"anonymous",actorId:"unrelated",shopRecordId:null,result:"denied",action:"review"},
    {...event,id:"secret",workspaceId:"foreign",shopRecordId:"outside",actorId:"unrelated",result:"private-result",target:"private-target",action:"private-action"},
  ]});
});

after(()=>{
  scratch?.cleanup();
  for(const [key,value] of Object.entries(previous)) {
    if(value===undefined)delete process.env[key];
    else process.env[key]=value;
  }
});

test("stable pagination reaches events older than 100 and includes the full UTC end date",async()=>{
  const query={actor:actorId,action:"designs.download",shop:shopRecordId,result:"ok",from:day,to:day};
  const ids:string[]=[];
  for(let number=1;number<=6;number++){
    const page=await history.activityPage(owner,"en",{...query,page:String(number)});
    assert.equal(page.invalid,false);
    assert.equal(page.total,128);
    assert.equal(page.pages,6);
    assert.equal(page.skip,(number-1)*history.eventPageSize);
    assert.equal(page.events.length,number===6?3:history.eventPageSize);
    ids.push(...page.events.map(e=>e.id));
  }
  assert.equal(new Set(ids).size,128);
  assert.equal(ids[0],"end");
  assert.equal(ids.at(-1),"event-000");
  assert.ok(!ids.includes("earlier") && !ids.includes("next"));
  const last=await history.activityPage(owner,"en",{...query,page:"99999999"});
  assert.equal(last.invalid,false);
  assert.equal(last.page,6);
});

test("actor and shop facets stay local, including archived shops and anonymous attempts",async()=>{
  const archivedPage=await history.activityPage(owner,"en",{shop:archived,actor:owner.accountId,result:"failed",action:"invite"});
  assert.equal(archivedPage.invalid,false);
  assert.deepEqual(archivedPage.events.map(e=>e.id),["other"]);
  const attempts=await history.activityPage(owner,"tr",{actor:"~other",shop:"~none"});
  assert.equal(attempts.invalid,false);
  assert.deepEqual(attempts.events.map(e=>e.id),["anonymous"]);
  assert.doesNotMatch(JSON.stringify(attempts),/unrelated|private-|outside/);
  const empty=await history.activityPage(owner,"de",{actor:owner.accountId,shop:shopRecordId});
  assert.equal(empty.invalid,false);
  assert.equal(empty.total,0);
  assert.deepEqual(empty.events,[]);
});

test("malformed and foreign filters fail closed and ownership is verified on each read",async()=>{
  for(const query of [{actor:"unrelated"},{shop:"outside"},{result:"private-result"},{action:"private-action"},
    {action:["review","invite"]},{page:"1e3"},{page:"0"},{page:"-1"},{page:"1000000000"},
    {from:"2026-02-29"},{to:"2026-12-01",from:"2026-12-02"}]){
    const page=await history.activityPage(owner,"en",query);
    assert.equal(page.invalid,true);
    assert.equal("events" in page,false);
  }
  await assert.rejects(history.activityPage({...owner,accountId:actorId},"en",{}));
  await assert.rejects(history.activityPage({...owner,workspaceId:"foreign"},"en",{}));
  await assert.rejects(history.activityPage({...owner,mfaVerifiedAt:null},"en",{}));
  await db.authMembership.update({where:{accountId_workspaceId:{workspaceId,accountId:owner.accountId}},data:{suspendedAt:new Date()}});
  await assert.rejects(history.activityPage(owner,"en",{}));
});
