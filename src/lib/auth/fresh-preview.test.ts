import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
let scratch:ScratchDb;let store:typeof import("./store");let prisma:typeof import("../db").prisma;
const previous={DATABASE_URL:process.env.DATABASE_URL,SESSION_SECRET:process.env.SESSION_SECRET,APP_PASSWORD:process.env.APP_PASSWORD,AUTH_OWNER_EMAIL:process.env.AUTH_OWNER_EMAIL,AUTH_EMPTY_OWNER_SIGNUP:process.env.AUTH_EMPTY_OWNER_SIGNUP,VERCEL_ENV:process.env.VERCEL_ENV};
const email="reserved@example.test",pass="new private workspace password";
before(async()=>{
 scratch=await createScratchDb();process.env.DATABASE_URL=scratch.url;process.env.SESSION_SECRET="fresh-preview-test-secret".repeat(2);delete process.env.APP_PASSWORD;delete process.env.AUTH_OWNER_EMAIL;process.env.AUTH_EMPTY_OWNER_SIGNUP="1";process.env.VERCEL_ENV="development";
 store=await import("./store");({platformPrisma:prisma}=await import("../db"));
});
after(async()=>{scratch.cleanup();for(const[k,v]of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
test("first owner can register without a shared password or reserved email only when all business tables are empty",async()=>{
 assert.equal(await store.getOwner(),null);
 await prisma.setting.create({data:{key:"legacy-secret-fixture",value:"must not become accessible"}});
 assert.equal(await store.registerAccount(email,"Reserved",pass,pass),null);
 assert.equal(await store.getOwner(),null);
 await prisma.setting.delete({where:{key:"legacy-secret-fixture"}});
 // The reset leaves the schema and reserved owner workspace, but no business records.
 const models=(prisma as unknown as {_runtimeDataModel:{models:Record<string,unknown>}})._runtimeDataModel.models;
 for(const name of Object.keys(models).filter(x=>!x.startsWith("Auth"))){
   const count=await scratch.client.execute('SELECT COUNT(*) AS n FROM "'+name+'"');
   if(Number(count.rows[0].n)>0) await scratch.client.execute('DELETE FROM "'+name+'"');
 }
 const owner=await store.registerAccount(email,"Reserved",pass,pass);
 assert.ok(owner);assert.equal(owner.workspaceId,"owner");assert.ok(await store.authenticateAccount(email,pass));
 assert.equal(await store.registerAccount(email,"duplicate",pass,pass),null);
 const regular=await store.registerAccount("other@example.test","Other",pass,pass);assert.ok(regular);assert.notEqual(regular.workspaceId,"owner");
});
