import assert from "node:assert/strict";
import { test } from "node:test";
import { createScratchDb, applyMigrations } from "../../test-support/scratch-db";

test("additive SaaS migration keeps already created owner, credentials and session history",async()=>{
  const scratch=await createScratchDb({upTo:"20270107000000_owner_auth"});
  try {
    await scratch.client.execute({sql:"INSERT INTO AuthAccount(id,email,passwordHash,updatedAt) VALUES(?,?,?,CURRENT_TIMESTAMP)",args:["owner","existing@example.test","fixture-hash"]});
    await scratch.client.execute({sql:"INSERT INTO AuthSession(tokenHash,accountId,accountVersion,method,expiresAt) VALUES(?,?,?,?,?)",args:["fixture","owner",1,"password","2027-01-01"]});
    const before=(await scratch.client.execute("SELECT id,email,passwordHash FROM AuthAccount")).rows;
    await applyMigrations(scratch.client,["20270108000000_saas_accounts"]);
    assert.deepEqual((await scratch.client.execute("SELECT id,email,passwordHash FROM AuthAccount")).rows,before);
    assert.equal((await scratch.client.execute("SELECT workspaceId FROM AuthSession WHERE tokenHash='fixture'")).rows[0].workspaceId,"owner");
    assert.equal((await scratch.client.execute("SELECT accountId FROM AuthMembership WHERE workspaceId='owner'")).rows[0].accountId,"owner");
    assert.equal((await scratch.client.execute("SELECT COUNT(*) n FROM AuthWorkspace")).rows[0].n,1);
  } finally {scratch.cleanup();}
});
