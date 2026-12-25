import "../../test-support/server-only-stub";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { createScratchDb } from "../../test-support/scratch-db";

test("browser account changes keep existing verified sessions separate", async ctx => {
  const scratch = await createScratchDb();
  const old = { ...process.env };
  Object.assign(process.env, { DATABASE_URL: scratch.url, VERCEL_ENV: "development",
    SESSION_SECRET: randomBytes(48).toString("hex"), AUTH_MFA_REQUIRED: "1" });
  const { platformPrisma: db } = await import("../db");
  const jar = new Map<string, {value:string}>();
  const store = {
    get: (key:string) => jar.get(key),
    set: (key:string, value:string, opts:{httpOnly?:boolean;maxAge?:number}) => {
      if (key !== "jvs_account_change") assert.equal(opts.httpOnly,true);
      if (opts.maxAge === 0) jar.delete(key);
      else jar.set(key,{value});
    },
    delete: (key:string) => jar.delete(key),
  };
  ctx.mock.method(createRequire(__filename)("next/headers"),"cookies",async()=>store);
  try {
    const { issueSession, verifyDatabaseSession, revokeSession } = await import("./store");
    const { SESSION_COOKIE, verifySessionEnvelope } = await import("../session-token");
    const { browserAccounts, addBrowserSession, sealAccounts, openAccounts, changeBrowserAccount } = await import("./browser-accounts");
    const { saveShopSelection, SHOP_VIEW_COOKIE, decodeShopView, mutationScope } = await import("../etsy/shop-view");
    const { POST } = await import("../../app/api/account/browser/route");
    const { proxy } = await import("../../proxy");
    const { NextRequest } = await import("next/server");
    const proof = (id:string) => ({ id, workspaceId:"space-"+id, sessionVersion:1 });
    for (const id of ["alpha","beta","gamma"]) {
      const workspaceId = proof(id).workspaceId;
      await db.authWorkspace.create({data:{id:workspaceId,name:workspaceId}});
      await db.authAccount.create({data:{id,email:id+"@example.test",emailVerifiedAt:new Date(),passwordHash:"test",
        firstName:id,lastName:"Account",memberships:{create:{workspaceId,role:"owner"}}}});
      await db.authWorkspaceShop.create({data:{id:"shop-"+id,workspaceId,etsyShopId:id,name:id,source:"managed"}});
    }
    const fresh = async (id:string) => {
      const token = await issueSession(proof(id),"password",new Date());
      assert.ok(token);
      return token;
    };
    const token = () => jar.get(SESSION_COOKIE)?.value;
    const current = async () => {
      const session = await verifyDatabaseSession(token());
      assert.ok(session);
      return session;
    };
    const menu = async () => browserAccounts(await verifyDatabaseSession(token()));
    const signIn = async (id:string) => {
      const next = await fresh(id);
      await addBrowserSession(next);
      return next;
    };
    const endpoint = (revision:string, command:string, choice:string, site="same-origin") =>
      POST(new Request("https://example.test/api/account/browser", {method:"POST",headers:{
        "sec-fetch-site":site,"x-jvs-command":command,"x-jvs-browser":revision,"x-jvs-choice":choice,
      }}));
    const foreign = await fresh("alpha");
    const alpha = await signIn("alpha");
    const initial = await current();
    await saveShopSelection(initial,"shop-alpha");
    const oldScope = mutationScope(initial,{selectedId:"shop-alpha",legacyBusiness:false});
    const beta = await signIn("beta");
    await saveShopSelection(await current(),"shop-beta");
    const first = await menu();
    const alphaChoice = first.others[0].ref;

    await ctx.test("cookies are encrypted, choices contain no session credentials and unknown targets fail", async () => {
      const id = (await verifySessionEnvelope(alpha))!.sessionId;
      const sealed = await sealAccounts([id,id]);
      assert.ok(!sealed.includes(id));
      assert.deepEqual(await openAccounts(sealed), [id]);
      assert.deepEqual(await openAccounts(sealed.slice(0,50)+"!"+sealed.slice(51)), []);
      assert.deepEqual(await openAccounts("not-a-cookie"), []);
      assert.deepEqual(first.others.map(a=>a.email),["alpha@example.test"]);
      for (const secret of [alpha,beta,id,initial.tokenHash,foreign]) assert.ok(!JSON.stringify(first).includes(secret));
      assert.equal((await endpoint(first.revision,"switch",alphaChoice,"cross-site")).status,403);
      assert.equal((await endpoint(first.revision,"remove","unknown")).status,409);
      assert.equal((await current()).accountId,"beta");
      assert.equal(await issueSession(proof("gamma"),"password"),null);
    });

    await ctx.test("switching restores each shop and never renews another session or accepts an old tab",async()=>{
      const before = await db.authSession.findUniqueOrThrow({where:{tokenHash:initial.tokenHash}});
      const stale = new NextRequest("https://example.test/account",{method:"POST",headers:{
        cookie: SESSION_COOKIE+"="+token(), "next-action":"test", "x-jvs-action-scope":oldScope,
      }});
      assert.equal((await proxy(stale)).status,409);
      stale.headers.delete("x-jvs-action-scope");
      assert.equal((await proxy(stale)).status,409);
      assert.equal((await endpoint(first.revision,"switch",alphaChoice)).status,200);
      assert.equal((await current()).tokenHash,initial.tokenHash);
      assert.equal(await decodeShopView(await current(),jar.get(SHOP_VIEW_COOKIE)?.value),"shop-alpha");
      assert.equal((await endpoint(first.revision,"all","")).status,409);
      const second=await menu();
      assert.equal(await changeBrowserAccount(second.revision,"switch",second.others[0].ref),"/");
      assert.equal(await decodeShopView(await current(),jar.get(SHOP_VIEW_COOKIE)?.value),"shop-beta");
      const after = await db.authSession.findUniqueOrThrow({where:{tokenHash:initial.tokenHash}});
      assert.equal(after.expiresAt.getTime(),before.expiresAt.getTime());
      assert.equal(after.sessionRef,before.sessionRef);
      assert.equal(await db.authSession.count(),3);
    });

    await ctx.test("expired, suspended, unverified and remotely ended sessions cannot be resumed",async()=>{
      const snapshot=await menu();
      const key={tokenHash:initial.tokenHash};
      const row=await db.authSession.findUniqueOrThrow({where:key});
      async function unavailable(){
        assert.deepEqual((await menu()).others,[]);
        assert.equal(await changeBrowserAccount(snapshot.revision,"switch",alphaChoice),null);
        assert.equal((await current()).accountId,"beta");
      }
      await db.authSession.update({where:key,data:{expiresAt:new Date(0)}});
      await unavailable();
      await db.authSession.update({where:key,data:{expiresAt:row.expiresAt,mfaVerifiedAt:null}});
      await unavailable();
      await db.authSession.update({where:key,data:{mfaVerifiedAt:row.mfaVerifiedAt}});
      await db.authMembership.updateMany({where:{accountId:"alpha"},data:{suspendedAt:new Date()}});
      await unavailable();
      await db.authMembership.updateMany({where:{accountId:"alpha"},data:{suspendedAt:null}});
      await db.authAccount.update({where:{id:"alpha"},data:{emailVerifiedAt:null}});
      await unavailable();
      await db.authAccount.update({where:{id:"alpha"},data:{emailVerifiedAt:new Date()}});
      await revokeSession(alpha);
      await unavailable();
    });

    await ctx.test("duplicate login replaces only the matching session and removing a saved account revokes it",async()=>{
      const gamma=await signIn("gamma");
      const newer=await signIn("beta");
      assert.equal(await verifyDatabaseSession(beta),null);
      const snapshot=await menu();
      assert.deepEqual(snapshot.others.map(row=>row.email),["gamma@example.test"]);
      assert.equal((await endpoint(snapshot.revision,"remove",snapshot.others[0].ref)).status,200);
      assert.equal(await verifyDatabaseSession(gamma),null);
      assert.equal(token(),newer);
      assert.deepEqual((await menu()).others,[]);
    });

    await ctx.test("signing out one keeps a chooser, signing out all leaves the same account on another device alone",async()=>{
      const active=await signIn("alpha");
      await changeBrowserAccount((await menu()).revision,"logout","");
      assert.equal(token(),undefined);
      assert.equal(await verifyDatabaseSession(active),null);
      const chooser=await menu();
      assert.equal(chooser.current,null);
      assert.equal(chooser.others.length,1);
      assert.equal(await changeBrowserAccount(chooser.revision,"switch",chooser.others[0].ref),"/");
      await signIn("alpha");
      await signIn("gamma");
      assert.equal((await menu()).others.length,2);
      await changeBrowserAccount((await menu()).revision,"all","");
      assert.equal(token(),undefined);
      assert.deepEqual((await menu()).others,[]);
      assert.equal(await db.authSession.count(),1);
      assert.ok(await verifyDatabaseSession(foreign));
    });
  } finally {
    await db.$disconnect();
    scratch.cleanup();
    for (const key in process.env) if (!(key in old)) delete process.env[key];
    Object.assign(process.env,old);
  }
});
