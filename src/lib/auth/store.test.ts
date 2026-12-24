import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomBytes } from "node:crypto";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import { NextRequest } from "next/server";
let scratch: ScratchDb;
let store: typeof import("./store");
let tokenLib: typeof import("../session-token");
let proxy: typeof import("../../proxy").proxy;
const original = { DATABASE_URL:process.env.DATABASE_URL,APP_PASSWORD:process.env.APP_PASSWORD,SESSION_SECRET:process.env.SESSION_SECRET,AUTH_OWNER_EMAIL:process.env.AUTH_OWNER_EMAIL,VERCEL_ENV:process.env.VERCEL_ENV,VERCEL_GIT_COMMIT_REF:process.env.VERCEL_GIT_COMMIT_REF };
const ownerEmail="owner@example.test", bootstrap="temporary site passphrase", pass="secure workspace passphrase";
let owner: Awaited<ReturnType<typeof store.authenticateAccount>>;
let alice: Awaited<ReturnType<typeof store.registerAccount>>;
let bob: Awaited<ReturnType<typeof store.registerAccount>>;

before(async()=>{
  scratch=await createScratchDb();
  process.env.DATABASE_URL=scratch.url;process.env.APP_PASSWORD=bootstrap;process.env.SESSION_SECRET="local-saas-test-secret".repeat(2);process.env.AUTH_OWNER_EMAIL=ownerEmail;process.env.VERCEL_ENV="development";
  store=await import("./store");tokenLib=await import("../session-token");({proxy}=await import("../../proxy"));
});
after(async()=>{
  scratch.cleanup();
  for(const [key,value] of Object.entries(original)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
});
test("normal first login claims legacy data only with reserved email and old password; no setup form",async()=>{
  assert.equal(await store.registerAccount(ownerEmail,"Fake owner",pass,pass),null);
  assert.equal(await store.authenticateAccount("other@example.test",bootstrap),null);
  assert.equal(await store.authenticateAccount(ownerEmail,"wrong"),null);
  owner=await store.authenticateAccount(" OWNER@EXAMPLE.TEST ",bootstrap);
  assert.ok(owner);
  assert.equal(owner.workspaceId,"owner");
  const row=await store.getOwner();
  assert.equal(row?.email,ownerEmail);
  assert.ok(row?.passwordHash.startsWith("scrypt-v1:"));
  delete process.env.APP_PASSWORD;
  assert.ok(await store.authenticateAccount(ownerEmail,bootstrap));
});
test("signups have unique workspaces and cannot access or claim legacy application data",async()=>{
  alice=await store.registerAccount("alice@example.test","Alice",pass,pass);assert.ok(alice);
  bob=await store.registerAccount("bob@example.test","Bob",pass,pass);assert.ok(bob);
  assert.notEqual(alice.workspaceId,bob.workspaceId);assert.notEqual(alice.workspaceId,"owner");
  assert.equal(await store.registerAccount("alice@example.test","duplicate",pass,pass),null);
  assert.ok(await store.authenticateAccount("alice@example.test",pass));
  assert.equal(await store.issueSession({...alice,workspaceId:bob.workspaceId},"password"),null);
  assert.equal(await store.issueSession({...alice,workspaceId:"owner"},"password"),null);
  const aliceCookie=(await store.issueSession(alice,"password"))!;
  const aliceSession=(await store.verifyDatabaseSession(aliceCookie))!;
  assert.equal(aliceSession.workspaceId,alice.workspaceId);
  assert.equal(aliceSession.legacyAccess,false);
  assert.equal(aliceSession.email,"alice@example.test");
  const bobCookie=(await store.issueSession(bob,"password"))!;
  const ownerCookie=(await store.issueSession(owner!,"password"))!;
  const request=(path:string,token:string)=>new NextRequest("https://preview.example.test"+path,{headers:{cookie:tokenLib.SESSION_COOKIE+"="+token}});
  for(const token of [aliceCookie,bobCookie]){
    for(const path of ["/","/catalog","/listings","/settings","/designs","/new-product","/sales"]){
      const response=await proxy(request(path,token));
      assert.equal(response.headers.get("x-middleware-next"),"1",path);
    }
    assert.equal((await proxy(request("/api/bulk/export",token))).status,403);
    assert.equal((await proxy(request("/api/drive/file/fixture",token))).headers.get("x-middleware-next"),"1");
    assert.equal((await proxy(request("/workspace",token))).headers.get("x-middleware-next"),"1");
    assert.equal((await proxy(request("/settings/account",token))).headers.get("x-middleware-next"),"1");
  }
  assert.equal((await proxy(request("/catalog",ownerCookie))).headers.get("x-middleware-next"),"1");
  assert.equal(await store.verifyDatabaseSession(await tokenLib.signSessionToken(randomBytes(32).toString("base64url"),alice.id,bob.workspaceId)),null);
  // A tampered envelope cannot switch a database session to another workspace.
  const e=await tokenLib.verifySessionEnvelope(aliceCookie);assert.ok(e);
  assert.equal(await store.verifyDatabaseSession(await tokenLib.signSessionToken(e.sessionId,alice.id,bob.workspaceId)),null);
  assert.equal(await store.verifyDatabaseSession(await tokenLib.signSessionToken(e.sessionId,bob.id,bob.workspaceId)),null);
  assert.ok(await store.revokeAllSessions(aliceSession));
  assert.equal(await store.verifyDatabaseSession(aliceCookie),null);
  assert.equal((await proxy(request("/api/drive/file/fixture",aliceCookie))).status,401);
  assert.ok(await store.verifyDatabaseSession(bobCookie));
  assert.ok(await store.verifyDatabaseSession(ownerCookie));
});
test("Google signup creates private workspaces and never automatically merges a reserved or password email",async()=>{
  assert.equal(await store.authenticateGoogle("unexpected",ownerEmail),null);
  assert.equal(await store.authenticateGoogle("other","alice@example.test"),null);
  const g=await store.authenticateGoogle("google-charlie","charlie@example.test");assert.ok(g);
  assert.notEqual(g.workspaceId,"owner");
  const t=(await store.issueSession(g,"google"))!;
  const s=(await store.verifyDatabaseSession(t))!;
  assert.equal(s.hasPassword,false);assert.equal(s.emailVerified,true);
  assert.equal(store.canSetFirstPassword(s),true);
  assert.equal(await store.unlinkGoogle(s),null);
  const made=await store.changeAccountPassword(s,null,pass,pass);assert.ok(made);
  assert.equal(await store.verifyDatabaseSession(t),null);
  assert.ok(await store.authenticateAccount("charlie@example.test",pass));
  const same=await store.authenticateGoogle("google-charlie","changed-google-email@example.test");assert.equal(same?.id,g.id);
  const session=(await store.verifyDatabaseSession(await store.issueSession(made,"password")))!;
  assert.equal(await store.linkGoogle(session,"google-charlie","charlie@example.test"),true);
  assert.equal(await store.linkGoogle(session,"different-google","charlie@example.test"),false);
  assert.ok(await store.unlinkGoogle(session));
  assert.equal(await store.authenticateGoogle("google-charlie","charlie@example.test"),null);
});
test("password changes revoke only that account, registration stays closed in production",async()=>{
  const account=(await store.authenticateAccount("bob@example.test",pass))!;
  const token=(await store.issueSession(account,"password"))!;
  const session=(await store.verifyDatabaseSession(token))!;
  const fresh=await store.changeAccountPassword(session,pass,"a new secure password fixture","a new secure password fixture");
  assert.ok(fresh);assert.equal(await store.verifyDatabaseSession(token),null);
  assert.equal(await store.authenticateAccount("bob@example.test",pass),null);
  assert.ok(await store.authenticateAccount("bob@example.test","a new secure password fixture"));
  assert.ok(await store.authenticateAccount(ownerEmail,bootstrap));
  process.env.VERCEL_ENV="production";
  assert.equal(await store.canRegister(),false);
  assert.equal(await store.registerAccount("new@example.test","New",pass,pass),null);
  process.env.VERCEL_ENV="development";
});
test("rate limiting remains persisted and bounded",async()=>{
  const now=new Date("2026-12-24T00:00:00Z");
  for(let i=0;i<12;i++)assert.equal(await store.allowAuthAttempt("fixture-ip",now),true);
  assert.equal(await store.allowAuthAttempt("fixture-ip",now),false);
  assert.equal(await store.allowAuthAttempt("other-ip",now),true);
  assert.equal(await store.allowAuthAttempt("fixture-ip",new Date(now.getTime()+600000)),true);
});
