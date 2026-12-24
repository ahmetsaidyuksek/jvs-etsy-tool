import assert from "node:assert/strict";
import { test } from "node:test";
import { SignJWT } from "jose";
import { signSessionToken, verifySessionPrincipal, verifySessionToken, getSessionSecret } from "./session-token";
import { OWNER_PRINCIPAL } from "./workspace";

test("owner session is workspace-bound and is revoked when the password changes", async () => {
  const previous = { APP_PASSWORD: process.env.APP_PASSWORD, SESSION_SECRET: process.env.SESSION_SECRET };
  try {
    process.env.APP_PASSWORD = "test-owner-password";
    process.env.SESSION_SECRET = "x".repeat(32);
    const token = await signSessionToken();
    assert.ok(token);
    assert.deepEqual(await verifySessionPrincipal(token), OWNER_PRINCIPAL);
    assert.equal(await verifySessionToken(token + "x"), false);
    // A previously issued v1 owner JWT did not bind the password/workspace.
    const legacy = await new SignJWT({ sub: "owner" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(getSessionSecret()!);
    assert.equal(await verifySessionToken(legacy), false);
    // Even a valid signature cannot authorize a different workspace or role.
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(process.env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const derived = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("jvs-dashboard-session-v2:" + process.env.APP_PASSWORD)));
    for (const claims of [{ ...OWNER_PRINCIPAL, workspaceId: "other" }, { ...OWNER_PRINCIPAL, role: "member" }, { ...OWNER_PRINCIPAL, sub: "other" }]) {
      const other = await new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setIssuer("jvs-etsy-tool").setAudience("jvs-dashboard").setIssuedAt().setExpirationTime("1h").sign(derived);
      assert.equal(await verifySessionToken(other), false);
    }
    process.env.APP_PASSWORD = "different-test-password";
    assert.equal(await verifySessionToken(token), false);
    assert.ok(await verifySessionToken(await signSessionToken()));
    delete process.env.APP_PASSWORD;
    assert.equal(await signSessionToken(), null);
    assert.equal(await verifySessionToken(token), false);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
