import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { authKey, signSessionToken, verifySessionEnvelope, getSessionSecret } from "./session-token";

test("v4 envelope binds account, workspace and random session ID and does not require APP_PASSWORD", async () => {
  const previous = { APP_PASSWORD: process.env.APP_PASSWORD, SESSION_SECRET: process.env.SESSION_SECRET };
  try {
    process.env.APP_PASSWORD = "test-owner-password";
    process.env.SESSION_SECRET = "x".repeat(32);
    const id = randomBytes(32).toString("base64url");
    const account = "user-123", workspace = "workspace-456";
    const token = await signSessionToken(id,account,workspace);
    assert.ok(token);
    assert.deepEqual(await verifySessionEnvelope(token),{sessionId:id,accountId:account,workspaceId:workspace});
    assert.equal(await verifySessionEnvelope(token+"x"),null);
    const legacy = await new SignJWT({sub:"owner"}).setProtectedHeader({alg:"HS256"}).setExpirationTime("1h").sign(getSessionSecret()!);
    assert.equal(await verifySessionEnvelope(legacy),null);
    const old = await new SignJWT({sub:"owner",workspaceId:"owner",role:"owner"}).setProtectedHeader({alg:"HS256"}).setIssuer("jvs-etsy-tool").setAudience("jvs-dashboard-v3").setJti(id).setIssuedAt().setExpirationTime("1h").sign((await authKey("session"))!);
    assert.equal(await verifySessionEnvelope(old),null);
    const key=(await authKey("session-v4"))!;
    const bad=await new SignJWT({sub:account,workspaceId:workspace,role:"member"}).setProtectedHeader({alg:"HS256"}).setIssuer("jvs-etsy-tool").setAudience("jvs-dashboard-v4").setJti(id).setIssuedAt().setExpirationTime("1h").sign(key);
    assert.equal(await verifySessionEnvelope(bad),null);
    delete process.env.APP_PASSWORD;
    assert.deepEqual(await verifySessionEnvelope(token),{sessionId:id,accountId:account,workspaceId:workspace});
    process.env.SESSION_SECRET="y".repeat(32);
    assert.equal(await verifySessionEnvelope(token),null);
    assert.equal(await signSessionToken("not-random",account,workspace),null);
  } finally {
    for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
});
