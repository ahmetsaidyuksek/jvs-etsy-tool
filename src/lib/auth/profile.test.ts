import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { applyMigrations, listMigrations, createScratchDb } from "../../test-support/scratch-db";
import { accountLabel, initials, personNames, profileNames } from "./profile";
test("legacy and separately saved names display naturally, including compound given names",()=>{
 const legacy={displayName:"Ahmet Said Yüksek",email:"test@example.test"};
 assert.deepEqual(profileNames(legacy),{firstName:"Ahmet Said",lastName:"Yüksek"});
 const saved={...legacy,firstName:"Ahmet Said",lastName:"Yüksek"};
 assert.equal(accountLabel(saved),"Ahmet Said Yüksek");
 assert.equal(initials(saved),"AY");
 assert.deepEqual(personNames("  Ahmet   Said "," Yüksek "),{firstName:"Ahmet Said",lastName:"Yüksek"});
 assert.equal(personNames("Name"," "),null);
});
test("name migration preserves account and credentials; profile update changes only the authenticated account",async()=>{
 const scratch=await createScratchDb({upTo:"20270108000000_saas_accounts"});
 const prev={DATABASE_URL:process.env.DATABASE_URL,SESSION_SECRET:process.env.SESSION_SECRET,AUTH_OWNER_EMAIL:process.env.AUTH_OWNER_EMAIL,APP_PASSWORD:process.env.APP_PASSWORD,AUTH_EMAIL_OTP_REQUIRED:process.env.AUTH_EMAIL_OTP_REQUIRED,VERCEL_ENV:process.env.VERCEL_ENV};
 try{
  await scratch.client.execute({sql:"INSERT INTO AuthAccount(id,email,passwordHash,displayName,updatedAt) VALUES(?,?,?,?,CURRENT_TIMESTAMP)",args:["owner","existing@example.test","fixture","Former Full Name"]});
  await scratch.client.execute("INSERT INTO AuthMembership(accountId,workspaceId,role) VALUES('owner','owner','owner')");
  const before=(await scratch.client.execute("SELECT id,email,passwordHash,displayName FROM AuthAccount")).rows;
  await applyMigrations(scratch.client,["20270109000000_account_names"]);
  assert.deepEqual((await scratch.client.execute("SELECT id,email,passwordHash,displayName FROM AuthAccount")).rows,before);
  await applyMigrations(scratch.client,listMigrations().filter(x=>x>"20270109000000_account_names"));
  process.env.DATABASE_URL=scratch.url;process.env.SESSION_SECRET="account-profile-test-secret".repeat(2);process.env.VERCEL_ENV="development";delete process.env.AUTH_EMAIL_OTP_REQUIRED;delete process.env.AUTH_OWNER_EMAIL;
  const store=await import("./store"), {prisma}=await import("../db"), {proxy}=await import("../../proxy"), token=await import("../session-token");
  const pass="strong example password";
  const account=await store.registerAccount("private@example.test",{firstName:"Ada Jane",lastName:"Lovelace"},pass,pass);
  assert.ok(account);assert.notEqual(account.workspaceId,"owner");
  const cookie=(await store.issueSession(account,"password"))!;
  const sess=(await store.verifyDatabaseSession(cookie))!;
  assert.equal(sess.firstName,"Ada Jane");assert.equal(sess.lastName,"Lovelace");
  assert.equal(await store.updateAccountNames(sess,"Ada","Byron"),true);
  assert.equal((await store.verifyDatabaseSession(cookie))?.displayName,"Ada Byron");
  assert.equal((await prisma.authAccount.findUnique({where:{id:"owner"}}))?.displayName,"Former Full Name");
  const req=(path:string)=>new NextRequest("https://preview.example.test"+path,{headers:{cookie:token.SESSION_COOKIE+"="+cookie}});
  assert.equal((await proxy(req("/account"))).headers.get("x-middleware-next"),"1");
  assert.equal((await proxy(req("/settings"))).headers.get("x-middleware-next"),"1");
  assert.equal((await proxy(req("/api/drive/file/test"))).headers.get("x-middleware-next"),"1");
  await store.revokeAllSessions(sess);
  assert.equal(await store.updateAccountNames(sess,"No","Access"),false);
 }finally{scratch.cleanup();for(const[k,v]of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
