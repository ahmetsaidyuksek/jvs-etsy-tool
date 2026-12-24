import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { authKey, signSessionToken, verifySessionEnvelope, getSessionSecret } from "./session-token";
import { OWNER_PRINCIPAL } from "./workspace";

test("signed v3 envelope has a random session identifier, owner scope, and no APP_PASSWORD dependency", async () => {
  const previous = { APP_PASSWORD: process.env.APP_PASSWORD, SESSION_SECRET: process.env.SESSION_SECRET };
  try {
    process.env.APP_PASSWORD = "test-owner-password";
    process.env.SESSION_SECRET = "x".repeat(32);
    const id = randomBytes(32).toString("base64url");
    const token = await signSessionToken(id);
    assert.ok(token);
    assert.deepEqual(await verifySessionEnvelope(token), { sessionId: id });
    assert.equal(await verifySessionEnvelope(token + "x"), null);
    const legacy = await new SignJWT({ sub: "owner" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(getSessionSecret()!);
    assert.equal(await verifySessionEnvelope(legacy), null);
    const key = (await authKey("session"))!;
    for (const claims of [{ ...OWNER_PRINCIPAL, workspaceId: "other" }, { ...OWNER_PRINCIPAL, role: "member" }, { ...OWNER_PRINCIPAL, sub: "other" }]) {
      const other = await new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setIssuer("jvs-etsy-tool").setAudience("jvs-dashboard-v3").setJti(id).setIssuedAt().setExpirationTime("1h").sign(key);
      assert.equal(await verifySessionEnvelope(other), null);
    }
    delete process.env.APP_PASSWORD;
    assert.deepEqual(await verifySessionEnvelope(token), { sessionId: id });
    assert.ok(await signSessionToken(id));
    process.env.SESSION_SECRET = "y".repeat(32);
    assert.equal(await verifySessionEnvelope(token), null);
    assert.equal(await signSessionToken("not-random"), null);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
