import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import {test} from "node:test";
import {createScratchDb} from "../../test-support/scratch-db";
import type {AuthSession} from "../auth/store";
import {fixedRoles} from "./roles";
import {effectivePermissions,permissions} from "./permissions";
import {summarize} from "./scope";

const row=(shopRecordId:string,role:string)=>{
  const t=fixedRoles.find(t=>t.id==="fixed:"+role)!;
  return {shopRecordId,roleId:t.id,roleVersion:t.updatedAt,overrides:{},expiresAt:null};
};
test("fixed jobs have valid independent permissions, only Finance and Admin manage expenses",()=>{
  assert.deepEqual(fixedRoles.map(t=>t.name),["Admin","Listing","Designer","Sales","Finance"]);
  for(const t of fixedRoles){
    const summary=summarize(row("a",t.name.toLowerCase()),fixedRoles);
    assert.ok(summary.valid);
    assert.equal(summary.keys.includes("sales.expenses"),["Finance","Admin"].includes(t.name));
    if(t.name==="Sales"){
      assert.ok(summary.keys.includes("sales.revenue") && summary.keys.includes("sales.buyer"));
      assert.ok(!summary.keys.includes("sales.cost") && !summary.keys.includes("sales.profit"));
    }
  }
  assert.equal(summarize({...row("a","sales"),overrides:{"sales.cost":true}},fixedRoles).valid,false);
  assert.deepEqual(effectivePermissions(fixedRoles[0].permissions,"{}"),permissions);
  assert.equal(summarize({...row("a","admin"),overrides:{"sales.count":false}},fixedRoles).valid,false);
});
test("shop admin cannot act across shops, promote self or reveal unrelated activity",async()=>{
  const scratch=await createScratchDb();
  const old=process.env.DATABASE_URL;
  process.env.DATABASE_URL=scratch.url;
  const db=(await import("../db")).platformPrisma;
  try{
    const {dashboard}=await import("./dashboard");
    const {activityPage}=await import("./activity");
    const {changeTeam}=await import("./management");
    const {issueInvitation,reviewInvitation,answerInvitation}=await import("./invite");
    const {recordPresence,onlineStaff}=await import("./presence");
    const {assignments}=await import("./access");
    async function user(accountId:string){
      const workspaceId="space-"+accountId,email=accountId+"@example.test",tokenHash="fixture-"+accountId;
      await db.authWorkspace.create({data:{id:workspaceId,name:workspaceId}});
      await db.authAccount.create({data:{id:accountId,email,passwordHash:"unused",emailVerifiedAt:new Date()}});
      await db.authMembership.create({data:{accountId,workspaceId,role:"owner"}});
      await db.authSession.create({data:{tokenHash,accountId,workspaceId,accountVersion:1,method:"password",mfaVerifiedAt:new Date(),expiresAt:new Date(Date.now()+3600000)}});
      return {accountId,workspaceId,email,tokenHash,version:1,emailVerified:true,mfaVerifiedAt:new Date(),role:"owner"} as AuthSession;
    }
    const owner=await user("owner1"),admin=await user("manager"),worker=await user("worker"),other=await user("hidden");
    const {workspaceId}=owner;
    for(const id of ["a","b"])await db.authWorkspaceShop.create({data:{id,workspaceId,etsyShopId:id,name:"Shop "+id,source:"managed"}});
    for(const [actor,shopRecordId] of [[admin,"a"],[other,"b"]] as const){
      const accountId=actor.accountId;
      await db.authMembership.create({data:{accountId,workspaceId,role:"member"}});
      await db.teamAssignment.create({data:{workspaceId,accountId,shopRecordId,fixedRole:"fixed:admin",overrides:"{}"}});
    }
    const create={action:"role" as const,shopRecordId:"a",name:"Review",id:null,version:null,impact:[],keys:["sales.count" as const]};
    await changeTeam(admin,create,"a");
    await changeTeam(owner,{...create,shopRecordId:"b"});
    await assert.rejects(changeTeam(admin,{...create,name:"ADMIN"},"a"));
    await assert.rejects(changeTeam(admin,{...create,name:"bad",shopRecordId:"b"},"a"));
    await assert.rejects(changeTeam(admin,{action:"remove",accountId:admin.accountId,shopRecordId:"a"},"a"));
    await assert.rejects(changeTeam(admin,{action:"suspend",accountId:other.accountId},"a"));
    await assert.rejects(dashboard(admin,"b"));
    const managed=await dashboard(admin,"a");
    assert.deepEqual(managed.shops.map(s=>s.id),["a"]);
    assert.equal(managed.templates.length,6);
    assert.ok(!JSON.stringify(managed).includes(other.email));
    const custom=managed.templates.find(t=>!t.fixed)!;
    const customRow={...row("a","listing"),roleId:custom.id,roleVersion:custom.updatedAt};
    await assert.rejects(issueInvitation(admin,worker.email,[row("b","sales")],async()=>assert.fail(),"a"));
    await assert.rejects(issueInvitation(admin,owner.email,[row("a","sales")],async()=>assert.fail(),"a"));
    let token="";
    await issueInvitation(admin,worker.email,[row("a","sales")],async t=>{token=t},"a");
    const invite=await reviewInvitation(token,worker.email);
    assert.ok(invite);
    assert.equal(await answerInvitation(token,invite.id,worker,"accepted"),true);
    const accountId=worker.accountId;
    const access=(await assignments(db,worker,"a"))[0];
    assert.equal(access.roleName,"Sales");
    assert.ok(!access.keys.includes("sales.profit"));
    await assert.rejects(dashboard(worker,"a"));
    const member=(await dashboard(admin,"a")).members.find(m=>m.id===accountId)!;
    const assign={action:"assign" as const,accountId,row:customRow,revision:member.revisions.a};
    await changeTeam(admin,assign,"a");
    await assert.rejects(changeTeam(admin,assign,"a"));
    const remove={action:"deleteRole" as const,shopRecordId:"a",id:custom.id,version:custom.updatedAt};
    await assert.rejects(changeTeam(admin,remove,"a"));
    const events=await activityPage(admin,"en",{},"a");
    assert.ok(!events.invalid && events.events.every(e=>e.shopRecordId==="a"));
    assert.ok(!JSON.stringify(events).includes(other.email));
    assert.equal((await activityPage(admin,"en",{shop:"b"},"a")).invalid,true);
    assert.equal(await recordPresence(worker,"b"),false);
    assert.ok(await recordPresence(worker,"a"));
    assert.ok(await recordPresence(other,"b"));
    assert.equal((await onlineStaff(owner,null)).people.length,2);
    const online=await onlineStaff(admin,"a");
    assert.deepEqual(online.people.map(p=>p.email),[worker.email]);
    assert.ok(!JSON.stringify(online).includes(worker.tokenHash));
    await assert.rejects(onlineStaff(worker,"a"));
    await assert.rejects(onlineStaff(admin,"b"));
    await db.authSession.update({where:{tokenHash:worker.tokenHash},data:{lastActiveAt:new Date(Date.now()-181000)}});
    assert.equal((await onlineStaff(admin,"a")).people.length,0);
    await recordPresence(worker,"a");
    await recordPresence(worker,null);
    assert.equal((await onlineStaff(admin,"a")).people.length,0);
    await recordPresence(worker,"a");
    await changeTeam(admin,{action:"remove",accountId,shopRecordId:"a"},"a");
    assert.equal((await onlineStaff(admin,"a")).people.length,0);
    await changeTeam(admin,remove,"a");
    assert.equal((await db.teamRole.count({where:{shopRecordId:"b"}})),1);
    const email="pending@example.test";
    await issueInvitation(admin,email,[row("a","designer")],async t=>{token=t},"a");
    await db.teamAssignment.updateMany({where:{accountId:admin.accountId},data:{fixedRole:null,overrides:JSON.stringify(Object.fromEntries(permissions.map(k=>[k,true])))}});
    assert.equal(await reviewInvitation(token,email),null);
    await assert.rejects(dashboard(admin,"a"));
    assert.equal((await assignments(db,admin,"a"))[0].isAdmin,false);
  }finally{
    await db.$disconnect();scratch.cleanup();
    if(old===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=old;
  }
});
