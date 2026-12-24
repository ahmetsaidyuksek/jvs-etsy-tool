import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPair, SignJWT } from "jose";
import { beginGoogleFlow, readGoogleFlow, verifyGoogleIdToken } from "./google";

test("Google flow uses only identity scopes, PKCE, nonce, encrypted expiring state", async () => {
  const before = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-google-auth-secret".repeat(2);
  try {
    const config = { clientId: "test-client", clientSecret: "test-secret", redirectUri: "https://example.test/api/auth/google/callback" };
    const { url, encrypted } = await beginGoogleFlow(config, "link", "/settings/account", "a".repeat(64));
    assert.equal(url.origin, "https://accounts.google.com");
    assert.equal(url.searchParams.get("scope"), "openid email");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.searchParams.has("client_secret"), false);
    const flow = await readGoogleFlow(encrypted, url.searchParams.get("state"));
    assert.ok(flow);
    assert.equal(flow.mode, "link");
    assert.equal(flow.sessionHash, "a".repeat(64));
    assert.equal(flow.nonce, url.searchParams.get("nonce"));
    assert.equal(await readGoogleFlow(encrypted, "b".repeat(43)), null);
    assert.equal(await readGoogleFlow(encrypted + "bad", url.searchParams.get("state")), null);
  } finally {
    if (before === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = before;
  }
});

test("Google ID token verifies signature, issuer, audience, nonce, verified email and stable subject", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const getKey = async () => publicKey;
  const nonce = "test-nonce";
  const mint = (claims: Record<string, unknown>, issuer = "https://accounts.google.com", aud = "client") =>
    new SignJWT({ sub: "unique-google-id", email: "OWNER@example.test", email_verified: true, nonce, ...claims })
      .setProtectedHeader({ alg: "RS256" }).setIssuer(issuer).setAudience(aud).setIssuedAt().setExpirationTime("5m").sign(privateKey);
  const valid = await mint({});
  assert.deepEqual(await verifyGoogleIdToken(valid, "client", nonce, getKey), { subject: "unique-google-id", email: "owner@example.test" });
  for (const token of [await mint({ nonce: "bad" }), await mint({ email_verified: false }), await mint({ azp: "other" }), await mint({}, "https://evil.test"), await mint({}, undefined, "other"), valid+"x"]) {
    await assert.rejects(verifyGoogleIdToken(token, "client", nonce, getKey));
  }
});
