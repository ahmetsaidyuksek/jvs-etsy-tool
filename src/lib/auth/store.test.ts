import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomBytes } from "node:crypto";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";

let scratch: ScratchDb;
let store: typeof import("./store");
let password: typeof import("./password");
let tokenLib: typeof import("../session-token");
const original = { DATABASE_URL: process.env.DATABASE_URL, APP_PASSWORD: process.env.APP_PASSWORD, SESSION_SECRET: process.env.SESSION_SECRET };
const email = "owner@example.test";
const oldPassword = "temporary site passphrase";
const accountPassword = "different private account passphrase";
const changedPassword = "another safe and private passphrase";
before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  process.env.APP_PASSWORD = oldPassword;
  process.env.SESSION_SECRET = "local-auth-test-secret".repeat(2);
  store = await import("./store");
  password = await import("./password");
  tokenLib = await import("../session-token");
});
after(async () => {
  scratch.cleanup();
  for (const [key,value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test("setup proves prior ownership exactly once and does not store plaintext", async () => {
  assert.equal(await store.setupOwner(email, "wrong", accountPassword, accountPassword), null);
  assert.equal(await store.setupOwner(email, oldPassword, accountPassword, "different"), null);
  const owner = await store.setupOwner(" OWNER@EXAMPLE.TEST ", oldPassword, accountPassword, accountPassword);
  assert.ok(owner);
  const row = await store.getOwner();
  assert.equal(row?.email, email);
  assert.ok(row?.passwordHash.startsWith("scrypt-v1:"));
  assert.notEqual(row?.passwordHash, accountPassword);
  assert.equal(await store.setupOwner("other@example.test", oldPassword, accountPassword, accountPassword), null);
  assert.equal(await store.authenticateOwner("other@example.test", accountPassword), null);
  assert.equal(await store.authenticateOwner(email, oldPassword), null);
  assert.ok(await store.authenticateOwner(email, accountPassword));
  delete process.env.APP_PASSWORD;
  assert.ok(await store.authenticateOwner(email, accountPassword));
});

test("database sessions are revocable, reject forged envelopes, and do not depend on bootstrap password", async () => {
  const owner = (await store.authenticateOwner(email, accountPassword))!;
  const token = (await store.issueSession(owner, "password"))!;
  const session = await store.verifyDatabaseSession(token);
  assert.ok(session);
  assert.equal(session.email, email);
  const forged = await tokenLib.signSessionToken(randomBytes(32).toString("base64url"));
  assert.equal(await store.verifyDatabaseSession(forged), null);
  assert.equal(await store.verifyDatabaseSession(token + "x"), null);
  await store.revokeSession(token);
  assert.equal(await store.verifyDatabaseSession(token), null);
});

test("Google cannot auto-register or auto-link by email, and signing out revokes all sessions", async () => {
  const owner = (await store.authenticateOwner(email, accountPassword))!;
  const t1 = (await store.issueSession(owner, "password"))!;
  const s1 = (await store.verifyDatabaseSession(t1))!;
  assert.equal(await store.authenticateGoogle("google-other"), null);
  assert.equal(await store.linkGoogle({ ...s1, createdAt: new Date(0) }, "google-123", "gmail@example.test"), false);
  assert.equal(await store.linkGoogle(s1, "google-123", "gmail@example.test"), true);
  assert.equal(await store.linkGoogle(s1, "google-other", "gmail@example.test"), false);
  assert.equal(await store.authenticateGoogle("google-other"), null);
  const linked = (await store.authenticateGoogle("google-123"))!;
  assert.ok(linked);
  const t2 = (await store.issueSession(linked, "google"))!;
  const s2 = (await store.verifyDatabaseSession(t2))!;
  assert.equal(s2.method, "google");
  assert.equal(store.canLinkGoogle(s2), false);
  assert.equal(await store.revokeAllSessions(s1), true);
  assert.equal(await store.verifyDatabaseSession(t1), null);
  assert.equal(await store.verifyDatabaseSession(t2), null);
  assert.equal(await store.verifyDatabaseSession(await store.issueSession(owner, "password")), null, "stale sign-in proof cannot create a usable session");
});

test("changing password invalidates old password and sessions; unlink invalidates Google sessions", async () => {
  const owner = (await store.authenticateOwner(email, accountPassword))!;
  const token = (await store.issueSession(owner, "password"))!;
  const session = (await store.verifyDatabaseSession(token))!;
  assert.equal(await store.changeOwnerPassword(session, "bad", changedPassword, changedPassword), null);
  const next = await store.changeOwnerPassword(session, accountPassword, changedPassword, changedPassword);
  assert.ok(next);
  assert.equal(await store.verifyDatabaseSession(token), null);
  assert.equal(await store.authenticateOwner(email, accountPassword), null);
  assert.ok(await store.authenticateOwner(email, changedPassword));
  const freshPasswordToken = (await store.issueSession(next, "password"))!;
  const freshPassword = (await store.verifyDatabaseSession(freshPasswordToken))!;
  const googleProof = (await store.authenticateGoogle("google-123"))!;
  const googleToken = (await store.issueSession(googleProof, "google"))!;
  assert.ok(await store.verifyDatabaseSession(googleToken));
  assert.equal(await store.unlinkGoogle((await store.verifyDatabaseSession(googleToken))!), null);
  assert.ok(await store.unlinkGoogle(freshPassword));
  assert.equal(await store.verifyDatabaseSession(googleToken), null);
  assert.equal(await store.authenticateGoogle("google-123"), null);
});

test("throttling is persisted, bounded per address, and resets in the next window", async () => {
  const now = new Date("2026-12-24T00:00:00Z");
  for (let i=0;i<12;i++) assert.equal(await store.allowAuthAttempt("fixture-ip", now), true);
  assert.equal(await store.allowAuthAttempt("fixture-ip", now), false);
  assert.equal(await store.allowAuthAttempt("another-ip", now), true);
  assert.equal(await store.allowAuthAttempt("fixture-ip", new Date(now.getTime()+600000)), true);
  assert.equal(password.validPassword("tiny"), false);
});
