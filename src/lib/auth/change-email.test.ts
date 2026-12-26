import "../../test-support/server-only-stub";
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {createScratchDb} from "../../test-support/scratch-db";

test("Email changes require the current password, live requesting session and one-time proof for the destination",async()=>{
 const scratch=await createScratchDb();
 const env={DATABASE_URL:process.env.DATABASE_URL,SESSION_SECRET:process.env.SESSION_SECRET,AUTH_OWNER_EMAIL:process.env.AUTH_OWNER_EMAIL};
 try{
  Object.assign(process.env,{DATABASE_URL:scratch.url,SESSION_SECRET:randomBytes(40).toString("hex"),AUTH_OWNER_EMAIL:"reserved@example.test"});
  const {platformPrisma:db}=await import("../db");
  const {hashPassword}=await import("./password");
  const {issueSession,verifyDatabaseSession}=await import("./store");
  const {requestEmailChange,confirmEmailChange}=await import("./change-email");
  const pass=randomBytes(16).toString("hex"),passwordHash=await hashPassword(pass);
  const id="person",workspaceId="private",email="original@example.test",newAddress="next@example.test";
  await db.authWorkspace.create({data:{id:workspaceId,name:"Private"}});
  await db.authAccount.create({data:{id,email,passwordHash,emailVerifiedAt:new Date(),memberships:{create:{workspaceId,role:"owner"}}}});
  await db.authAccount.create({data:{id:"other",email:"taken@example.test",passwordHash}});
  const create=()=>issueSession({id,workspaceId,sessionVersion:1},"password",new Date());
  const first=await create(),other=await create();
  const a=await verifyDatabaseSession(first),b=await verifyDatabaseSession(other);
  assert.ok(a&&b);
  let code="";
  const send=async(address:string,otp:string)=>{assert.equal(address,newAddress);code=otp;};
  for(const target of [email,"invalid","taken@example.test","reserved@example.test"]){
    assert.equal(await requestEmailChange(a,target,pass,"en",send),"invalid");
  }
  assert.equal(await requestEmailChange(a,newAddress,"incorrect","en",send),"invalid");
  assert.ok(!code);
  assert.equal(await requestEmailChange(a,newAddress.toUpperCase(),pass,"en",send),"sent");
  assert.ok(code);
  assert.equal(await confirmEmailChange(a,"different@example.test",code),false);
  assert.equal(await confirmEmailChange(b,newAddress,code),false);
  assert.equal(await confirmEmailChange(a,newAddress,code==="000000"?"000001":"000000"),false);
  assert.equal((await verifyDatabaseSession(first))?.email,email);
  assert.equal(await confirmEmailChange(a,newAddress,code),true);
  assert.equal(await confirmEmailChange(a,newAddress,code),false);
  assert.equal(await verifyDatabaseSession(other),null);
  const result=await verifyDatabaseSession(first);
  assert.ok(result?.emailVerified);
  assert.equal(result.email,newAddress);
  assert.equal(result.accountId,id);
  assert.equal(result.workspaceId,workspaceId);
  assert.equal(await requestEmailChange(b,"another@example.test",pass,"en",send),"invalid");
 }finally{
  scratch.cleanup();
  for(const [k,v] of Object.entries(env))if(v===undefined)delete process.env[k];else process.env[k]=v;
 }
});