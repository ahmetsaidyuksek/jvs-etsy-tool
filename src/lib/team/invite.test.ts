import "../../test-support/server-only-stub";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {createScratchDb, type ScratchDb} from "../../test-support/scratch-db";
import {includeGroup,summarize,scopeSchema} from "./scope";
import type {AuthSession} from "../auth/store";

let scratch: ScratchDb;
let db: typeof import("../db").platformPrisma;
let invites: typeof import("./invite");
let manage: typeof import("./management");
const initial = {DATABASE_URL:process.env.DATABASE_URL,VERCEL_ENV:process.env.VERCEL_ENV};
const workspaceId="host";
const owner={accountId:"host-user",workspaceId,email:"host@example.test"} as AuthSession;
const member={accountId:"guest",email:"guest@example.test"};
const rows = includeGroup([],["shop1","shop2"]);
rows[0].overrides["sales.count"]=true;
rows[1].overrides["listings.view"]=true;
rows[1].overrides["listings.create"]=true;

before(async()=>{
  scratch=await createScratchDb();
  process.env.DATABASE_URL=scratch.url;
  process.env.VERCEL_ENV="development";
  db=(await import("../db")).platformPrisma;
  invites=await import("./invite");
  manage=await import("./management");
  for(const actor of [owner,member]) {
    const id=actor.accountId;
    await db.authAccount.create({data:{id,email:actor.email,passwordHash:"unused",emailVerifiedAt:new Date()}});
    const wid=id===owner.accountId ? workspaceId : "guest-workspace";
    await db.authWorkspace.create({data:{id:wid,name:wid}});
    await db.authMembership.create({data:{accountId:id,workspaceId:wid,role:"owner"}});
  }
  for (const id of ["shop1","shop2","shop3"]) {
    await db.authWorkspaceShop.create({data:{id,workspaceId:id==="shop3" ? "guest-workspace" : workspaceId,etsyShopId:id}});
  }
});
after(()=>{
  scratch?.cleanup();
  for(const [key,value] of Object.entries(initial)) {
    if(value===undefined) delete process.env[key];
    else process.env[key]=value;
  }
});

test("group selection is a deduplicated snapshot and explicit denies survive template changes",()=>{
  const ids = ["shop1","shop1","shop2"];
  const selected = includeGroup([],ids);
  ids.push("shop3");
  assert.equal(selected.length,2);
  assert.equal(includeGroup(selected,ids)[0],selected[0]);
  const updatedAt = new Date().toISOString();
  const template={id:"template",shopRecordId:"shop1",name:"Custom",permissions:'["sales.count","listings.view"]',updatedAt};
  const row = {...selected[0],roleId:template.id,roleVersion:updatedAt,overrides:{"sales.count":false}};
  assert.deepEqual(summarize(row,[template]).keys,["listings.view"]);
  assert.equal(summarize({...row,roleVersion:null},[template]).valid,false);
  assert.equal(summarize({...row,expiresAt:new Date(0).toISOString()},[template]).valid,false);
  assert.equal(summarize({...row,overrides:{"listings.view":false,"listings.edit":true}},[template]).valid,false);
  assert.equal(scopeSchema.safeParse([row,row]).success,false);
  assert.equal(scopeSchema.safeParse([{...row,overrides:{"team.owner":true}}]).success,false);
});

async function send() {
  await db.teamInvitation.updateMany({where:{workspaceId},data:{createdAt:new Date(0)}});
  let token="";
  await invites.issueInvitation(owner,member.email,rows,async value=>{token=value});
  const invite=await invites.reviewInvitation(token,member.email);
  assert.ok(invite);
  assert.ok(!JSON.stringify(await db.teamInvitation.findMany()).includes(token));
  return {token,id:invite.id};
}

test("invites are workspace-bound, identity-bound, verified, single-use and leave own membership intact",async()=>{
  await assert.rejects(invites.issueInvitation(owner,member.email,[{...rows[0],shopRecordId:"shop3"}],async()=>assert.fail()));
  await assert.rejects(invites.issueInvitation({...owner,accountId:member.accountId},member.email,rows,async()=>assert.fail()));
  const first=await send();
  assert.equal(await db.teamAssignment.count(),0);
  assert.equal(await invites.canRegisterByInvitation(first.token,member.email),true);
  assert.equal(await invites.canRegisterByInvitation(first.token,owner.email),false);
  assert.equal(await invites.reviewInvitation(first.token,owner.email),null);
  assert.equal(await invites.answerInvitation(first.token,first.id,owner,"accepted"),false);
  await db.authAccount.update({where:{id:member.accountId},data:{emailVerifiedAt:null}});
  assert.equal(await invites.answerInvitation(first.token,first.id,member,"accepted"),false);
  await db.authAccount.update({where:{id:member.accountId},data:{emailVerifiedAt:new Date()}});
  const second=await send();
  assert.equal(await invites.answerInvitation(first.token,first.id,member,"accepted"),false);
  assert.equal(await invites.answerInvitation(second.token,first.id,member,"accepted"),false);
  assert.equal(await invites.answerInvitation(second.token,second.id,member,"declined"),true);
  assert.equal(await db.teamAssignment.count(),0);
  const third=await send();
  await manage.changeTeam(owner,{action:"revoke",id:third.id});
  assert.equal(await invites.answerInvitation(third.token,third.id,member,"accepted"),false);
  const fourth=await send();
  await db.teamInvitation.update({where:{id:fourth.id},data:{expiresAt:new Date(0)}});
  assert.equal(await invites.answerInvitation(fourth.token,fourth.id,member,"accepted"),false);
  const active=await send();
  assert.equal(await invites.answerInvitation(active.token,active.id,member,"accepted"),true);
  assert.equal(await invites.answerInvitation(active.token,active.id,member,"accepted"),false);
  const accountId=member.accountId;
  assert.equal(await db.authMembership.count({where:{accountId,role:"owner",workspaceId:"guest-workspace"}}),1);
  assert.equal(await db.authMembership.count({where:{workspaceId,accountId,role:"member"}}),1);
  assert.equal(await db.teamAssignment.count({where:{workspaceId,accountId}}),2);
  const access = await import("./access");
  const session={...member,workspaceId:"guest-workspace",emailVerified:true,mfaVerifiedAt:new Date(),version:1,tokenHash:"scratch-session"} as AuthSession;
  await db.authSession.create({data:{
    tokenHash:session.tokenHash,workspaceId:session.workspaceId,accountId,accountVersion:1,method:"password",
    expiresAt:new Date(Date.now()+3600000),mfaVerifiedAt:session.mfaVerifiedAt,
  }});
  assert.equal(await access.memberView({...session,mfaVerifiedAt:null},"shop2"),null);
  assert.equal(await access.memberView({...session,emailVerified:false},"shop2"),null);
  assert.equal(await access.memberView(session,"shop3"),null);
  assert.equal(await access.memberView(session,"shop2",true),null);
  const form = new FormData();
  form.set("action","listings.create");
  form.set("name","Local test");
  form.set("price","55678");
  assert.equal(await access.changeAssigned(session,"shop1",form),null);
  assert.equal(await access.changeAssigned(session,"shop2",form),true);
  const draft = await db.listing.findFirstOrThrow({where:{workspaceId,shopRecordId:"shop2"}});
  assert.equal(draft.price,0);
  assert.equal(draft.etsyListingId,null);
  const visible = await access.memberView(session,"shop2");
  assert.equal(visible?.listings?.length,1);
  assert.ok(!Object.hasOwn(visible!.listings![0],"price"));
  assert.equal((await access.memberView(session,"shop1"))?.count,0);
  const renewed=await send();
  await manage.changeTeam(owner,{action:"remove",accountId,shopRecordId:"shop1"});
  assert.equal(await invites.answerInvitation(renewed.token,renewed.id,member,"accepted"),false);
  assert.equal((await db.teamAssignment.findFirstOrThrow({where:{workspaceId,accountId}})).shopRecordId,"shop2");
  assert.equal(await access.memberView(session,"shop1"),null);
  await manage.changeTeam(owner,{action:"suspend",accountId});
  assert.ok((await db.authMembership.findFirstOrThrow({where:{workspaceId,accountId}})).suspendedAt);
  assert.equal(await access.memberView(session,"shop2"),null);
  assert.equal(await access.changeAssigned(session,"shop2",form),null);
  await manage.changeTeam(owner,{action:"resume",accountId});
  assert.equal((await db.authMembership.findFirstOrThrow({where:{workspaceId,accountId}})).suspendedAt,null);
  assert.ok(await access.memberView(session,"shop2"));
  await db.teamAssignment.updateMany({where:{accountId,workspaceId},data:{expiresAt:new Date(0)}});
  assert.equal(await access.changeAssigned(session,"shop2",form),null);
  assert.equal(await access.memberView(session,"shop2"),null);
  await manage.changeTeam(owner,{action:"disconnect",accountId});
  assert.equal(await db.teamAssignment.count(),0);
  assert.ok(!JSON.stringify(await db.teamEvent.findMany()).includes(active.token));
});

test("role edits require current impact review and revoke pending scopes before acceptance",async()=>{
  await manage.changeTeam(owner,{action:"role",shopRecordId:"shop1",id:null,version:null,name:"Auditor",keys:["sales.count"],impact:[]});
  const role = await db.teamRole.findFirstOrThrow({where:{workspaceId,name:"Auditor"}});
  const version=role.updatedAt.toISOString();
  const row={...rows[0],roleId:role.id,roleVersion:version,overrides:{}};
  const other={...rows[1],roleId:role.id,roleVersion:version,overrides:{"sales.count":false,"listings.view":true}};
  const sendRole=async()=>{
    await db.teamInvitation.updateMany({where:{workspaceId},data:{createdAt:new Date(0)}});
    let token="";
    await assert.rejects(invites.issueInvitation(owner,member.email,[row,other],async()=>assert.fail()));
    await invites.issueInvitation(owner,member.email,[row],async value=>{token=value});
    const invite = await invites.reviewInvitation(token,member.email);
    assert.ok(invite);
    return {id:invite.id,token};
  };
  const first = await sendRole();
  assert.ok(await invites.answerInvitation(first.token,first.id,member,"accepted"));
  const pending=await sendRole();
  const change={action:"role" as const,shopRecordId:"shop1",id:role.id,version,name:"Reviewer",keys:["listings.view" as const,"sales.count" as const]};
  await assert.rejects(manage.changeTeam(owner,{...change,impact:[]}));
  const current = await db.teamAssignment.findMany({where:{workspaceId,roleId:role.id}});
  assert.equal(current.length,1);
  const impact=current.map(item=>manage.impactKey(member.email,item.shopRecordId,item.overrides));
  await manage.changeTeam(owner,{...change,impact});
  assert.equal(await invites.answerInvitation(pending.token,pending.id,member,"accepted"),false);
  assert.equal((await db.teamInvitation.findUniqueOrThrow({where:{id:pending.id}})).status,"revoked");
  await assert.rejects(manage.changeTeam(owner,{...change,impact}));
});

test("closed signup only admits invited addresses through OTP and verified Google, with MFA before team access",async()=>{
  const previous={SESSION_SECRET:process.env.SESSION_SECRET,AUTH_MFA_REQUIRED:process.env.AUTH_MFA_REQUIRED,VERCEL_ENV:process.env.VERCEL_ENV};
  process.env.SESSION_SECRET="session-test-team-access".repeat(3);
  process.env.AUTH_MFA_REQUIRED="1";
  process.env.VERCEL_ENV="production";
  try {
    const auth=await import("../auth/store");
    const otp=await import("../auth/email-otp");
    const mfa=await import("../auth/mfa");
    const {assignedShops}=await import("./access");
    assert.equal(await auth.canRegister(),false);
    const pass="strong fixture passphrase 0913";
    for (const method of ["password","google"] as const) {
      const email = "invited-"+method+"@example.test";
      let token="";
      await invites.issueInvitation(owner,email,rows,async value=>{token=value});
      const review = await invites.reviewInvitation(token,email);
      assert.ok(review);
      assert.equal(await auth.authenticateGoogle("fixture-"+method,"wrong@example.test",token),null);
      assert.equal(await auth.authenticateGoogle("fixture-"+method,email),null);
      assert.equal(await auth.registerAccount(email,"Test Invite",pass,pass),null);
      assert.equal(await auth.registerAccount("wrong@example.test","Test Invite",pass,pass,undefined,token),null);
      let code="";
      if(method==="password"){
        assert.equal(await otp.sendEmailCode(email,"register","en",async(_,value)=>{code=value}),"sent");
        assert.equal(await auth.registerAccount(email,"Test Invite",pass,pass,undefined,token),null);
      }
      const account = method==="password"
        ? await auth.registerAccount(email,"Test Invite",pass,pass,code,token)
        : await auth.authenticateGoogle("fixture-"+method,email,token);
      assert.ok(account);
      assert.notEqual(account.workspaceId,workspaceId);
      assert.equal(await auth.issueSession(account,method),null);
      const challenge=await mfa.beginChallenge(account,method,"/invitation");
      const setup=await mfa.challengeView(challenge);
      assert.ok(setup?.stage==="setup");
      const completed=await mfa.finishChallenge(challenge,mfa.authenticator(setup.secret,email).generate());
      assert.ok(completed);
      assert.equal(completed.next,"/invitation");
      const session = await auth.verifyDatabaseSession(await auth.issueSession(completed.account,method,completed.verifiedAt));
      assert.ok(session?.emailVerified && session.mfaVerifiedAt);
      assert.equal(await invites.reviewInvitation(token,member.email),null);
      assert.equal((await assignedShops(session)).length,0);
      assert.equal(await invites.answerInvitation(token,review.id,session,"accepted"),true);
      assert.equal((await assignedShops(session)).length,2);
      assert.equal(await invites.canRegisterByInvitation(token,email),false);
      assert.equal((await auth.authenticateAccount(email,pass))?.workspaceId,method==="password" ? account.workspaceId : undefined);
    }
  } finally {
    for(const [key,value] of Object.entries(previous)) {
      if(value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
  }
});

test("archived shops cannot reopen signup, expose review data or grant pending access",async()=>{
  const invite=await send();
  await db.authWorkspaceShop.update({where:{id:"shop1"},data:{archivedAt:new Date()}});
  assert.equal(await invites.canRegisterByInvitation(invite.token,member.email),false);
  await assert.rejects(invites.reviewInvitation(invite.token,member.email));
  await assert.rejects(invites.answerInvitation(invite.token,invite.id,member,"accepted"));
  assert.equal(await db.teamAssignment.count({where:{shopRecordId:"shop1",accountId:member.accountId}}),1);
});
