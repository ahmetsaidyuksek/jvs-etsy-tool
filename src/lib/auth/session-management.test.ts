import "../../test-support/server-only-stub";
import {test} from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {Secret} from "otpauth";
import {createScratchDb,applyMigrations} from "../../test-support/scratch-db";
import {signInDetails,readNetwork} from "./sign-in-details";

const desktop="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36 Edg/133.0.0.0";
const phone="Mozilla/5.0 (iPhone; CPU iPhone OS 17_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.3 Mobile/15E148 Safari/604.1";
const tablet="Mozilla/5.0 (Linux; Android 12; SM-T505) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const headers=new Headers({"user-agent":desktop,"x-vercel-ip-city":encodeURIComponent("İzmir"),"x-vercel-ip-country":"TR",
  "x-vercel-forwarded-for":"2001:db8::123","x-forwarded-for":"192.0.2.5"});
test("sign-in display distinguishes mobile, tablet and desktop without storing a raw user agent",()=>{
  assert.deepEqual(signInDetails(headers,true),{deviceType:"computer",osName:"Windows",browserName:"Edge",ip:"2001:db8::123",city:"İzmir",country:"TR"});
  const mobile=signInDetails(new Headers({"user-agent":phone}),true);
  assert.deepEqual([mobile.deviceType,mobile.browserName,mobile.osName],["phone","Safari","iOS"]);
  const pad=signInDetails(new Headers({"user-agent":tablet}),true);
  assert.deepEqual([pad.deviceType,pad.browserName,pad.osName],["tablet","Chrome","Android"]);
  const local=signInDetails(headers,false);
  assert.ok(!local.ip&&!local.country&&!local.city);
  assert.deepEqual(signInDetails(new Headers({"x-vercel-forwarded-for":"invalid","x-vercel-ip-city":"%ZZ","x-vercel-ip-country":"XXX"}),true),
    {deviceType:null,osName:null,browserName:null,ip:null,city:null,country:null});
  assert.deepEqual(readNetwork("invalid"),{ip:null,city:null,country:null});
});
test("old and overlapping deployments retain distinct session controls and unknown sign-in fields",async()=>{
  const scratch=await createScratchDb({upTo:"20270115000000_preview_shop_roles"});
  try{
    const db=scratch.client;
    await db.execute("INSERT INTO AuthAccount(id,email,passwordHash,updatedAt) VALUES ('a','a@example.test','unused',CURRENT_TIMESTAMP)");
    const insert="INSERT INTO AuthSession(tokenHash,accountId,accountVersion,method,expiresAt) VALUES (?, 'a', 1, 'password', '2035-01-01')";
    await db.execute({sql:insert,args:["old"]});
    await applyMigrations(db,["20270116000000_preview_session_details"]);
    await db.execute({sql:insert,args:["overlap"]});
    const rows=(await db.execute("SELECT * FROM AuthSession")).rows;
    assert.equal(rows.length,2);
    assert.notEqual(rows[0].sessionRef,rows[1].sessionRef);
    for(const row of rows){
      assert.match(String(row.sessionRef),/^[a-f0-9]{32}$/);
      assert.equal(row.deviceType,null);
      assert.equal(row.signInNetwork,null);
    }
  }finally{scratch.cleanup()}
});
test("one-time MFA is required for revocation, other accounts stay private and affected cookies stop working",async()=>{
  const scratch=await createScratchDb();
  const saved={...process.env};
  const settings={DATABASE_URL:scratch.url,SESSION_SECRET:randomBytes(42).toString("hex"),AUTH_MFA_REQUIRED:"1",VERCEL_ENV:"development"};
  Object.assign(process.env,settings);
  const {platformPrisma:db}=await import("../db");
  try{
    const {issueSession,verifyDatabaseSession}=await import("./store");
    const {personalSessions,endSessions}=await import("./session-list");
    const {authenticator}=await import("./mfa");
    const {encrypt}=await import("../crypto");
    const {recordPresence}=await import("../team/presence");
    for(const id of ["alice","bob"]){
      await db.authWorkspace.create({data:{id,name:id}});
      await db.authAccount.create({data:{id,email:id+"@example.test",passwordHash:"fixture",emailVerifiedAt:new Date(),
        memberships:{create:{workspaceId:id,role:"owner"}}}});
    }
    async function login(id:string,source:Headers){
      const token=await issueSession({id,sessionVersion:1,workspaceId:id},"password",new Date(),signInDetails(source,true));
      assert.ok(token);
      const session=await verifyDatabaseSession(token);
      assert.ok(session);
      return {session,token};
    }
    // Use an independent test factor per scenario to avoid clock-based waits.
    async function enroll(){
      const accountId="alice";
      const secret=new Secret({size:20}).base32;
      const data={lastStep:BigInt(0),recoveryHashes:"[]",secret:encrypt(JSON.stringify({accountId,secret}))};
      await db.authAuthenticator.upsert({where:{accountId},create:{...data,accountId},update:data});
      return authenticator(secret,accountId).generate();
    }
    const {session,token}=await login("alice",headers);
    const other=await login("alice",new Headers({"user-agent":phone,"x-vercel-forwarded-for":"192.0.2.2"}));
    const foreign=await login("bob",new Headers({"x-vercel-forwarded-for":"192.0.2.3"}));
    const rows=await personalSessions(session);
    assert.equal(rows.length,2);
    assert.deepEqual(rows[0].lastActiveAt,rows[0].createdAt);
    assert.equal(rows[0].city,"İzmir");
    assert.equal(rows[1].ip,"192.0.2.2");
    assert.doesNotMatch(JSON.stringify(rows),/192\.0\.2\.3|tokenHash|Mozilla|signInNetwork/);
    const raw=await db.authSession.findUniqueOrThrow({where:{tokenHash:session.tokenHash}});
    assert.ok(raw.signInNetwork && !raw.signInNetwork.includes("İzmir") && !raw.signInNetwork.includes("2001:db8"));
    assert.ok(await recordPresence(session,null));
    assert.equal((await personalSessions(session))[0].ip,"2001:db8::123");
    const foreignRef=(await personalSessions(foreign.session))[0].ref;
    assert.equal(await endSessions(session,foreignRef,await enroll()),"changed");
    assert.ok(await verifyDatabaseSession(foreign.token));
    const code=await enroll();
    assert.equal(await endSessions(session,rows[1].ref,"wrong"),"invalidCode");
    assert.equal(await endSessions(session,"others",""),"invalidCode");
    assert.ok(await verifyDatabaseSession(other.token));
    assert.equal(await endSessions(session,rows[1].ref,code),"ended");
    assert.equal(await verifyDatabaseSession(other.token),null);
    assert.equal(await endSessions(session,"all",code),"invalidCode");
    assert.ok(await verifyDatabaseSession(token));
    assert.equal(await endSessions(session,rows[1].ref,await enroll()),"changed");
    const first=await login("alice",headers),second=await login("alice",headers);
    assert.equal(await endSessions(session,"others",await enroll()),"ended");
    assert.equal(await verifyDatabaseSession(first.token),null);
    assert.equal(await verifyDatabaseSession(second.token),null);
    assert.ok(await verifyDatabaseSession(token));
    const remaining=await login("alice",headers);
    assert.equal(await endSessions(session,rows[0].ref,await enroll()),"signedOut");
    assert.equal(await verifyDatabaseSession(token),null);
    assert.ok(await verifyDatabaseSession(remaining.token));
    assert.equal(await endSessions(session,"all",await enroll()),"invalidCode");
    assert.equal(await endSessions(remaining.session,"all",await enroll()),"signedOut");
    assert.equal(await verifyDatabaseSession(remaining.token),null);
    assert.ok(await verifyDatabaseSession(foreign.token));
  }finally{
    await db.$disconnect();scratch.cleanup();
    for(const key of Object.keys(settings)){
      if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];
    }
  }
});
