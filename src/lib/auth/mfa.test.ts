import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { createScratchDb, type ScratchDb } from "../../test-support/scratch-db";
import { requiresEmailVerification, requiresMfa } from "./email-policy";

let scratch: ScratchDb;
let mfa: typeof import("./mfa");
let auth: typeof import("./store");
let emailOtp: typeof import("./email-otp");
let db: typeof import("../db").platformPrisma;
const email = "owner@example.test";
const password = "mfa password fixture long enough";
const previous = { ...process.env };
let delivered = "";
const sender = async (_email: string, value: string) => { delivered = value; };

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  process.env.SESSION_SECRET = "mfa-fixture-secret".repeat(3);
  process.env.AUTH_OWNER_EMAIL = email;
  process.env.APP_PASSWORD = password;
  process.env.VERCEL_ENV = "development";
  delete process.env.AUTH_EMAIL_OTP_REQUIRED;
  delete process.env.AUTH_MFA_REQUIRED;
  delete process.env.AUTH_EMPTY_OWNER_SIGNUP;
  auth = await import("./store");
  emailOtp = await import("./email-otp");
  mfa = await import("./mfa");
  ({ platformPrisma: db } = await import("../db"));
});

after(async () => {
  scratch.cleanup();
  for (const key of ["DATABASE_URL", "SESSION_SECRET", "AUTH_OWNER_EMAIL", "APP_PASSWORD", "VERCEL_ENV",
    "AUTH_EMAIL_OTP_REQUIRED", "AUTH_MFA_REQUIRED", "AUTH_EMPTY_OWNER_SIGNUP"]) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

test("Preview owner requires verified email and authenticator after password, Google and password reset", async () => {
  const owner = await auth.authenticateAccount(email, password);
  assert.ok(owner);
  const legacy = await auth.issueSession(owner, "password");
  assert.ok(legacy);
  process.env.VERCEL_ENV = "preview";
  assert.ok(requiresEmailVerification() && requiresMfa());
  assert.equal(await auth.verifyDatabaseSession(legacy), null);
  assert.equal(await auth.issueSession(owner, "password"), null);
  const challenge = await mfa.beginChallenge(owner, "password", "/invitation");
  assert.equal((await mfa.challengeView(challenge))?.stage, "email");
  assert.equal(await mfa.finishChallenge(challenge, "123456"), null);
  assert.equal(await emailOtp.sendEmailCode(email, "verify", "en", sender), "sent");
  assert.ok(await mfa.confirmChallengeEmail(challenge, delivered));
  assert.equal(await mfa.confirmChallengeEmail(challenge, delivered), false);
  const view = await mfa.challengeView(challenge);
  assert.ok(view?.stage === "setup");
  const app = mfa.authenticator(view.secret, email);
  const code = app.generate();
  const result = await mfa.finishChallenge(challenge, code);
  assert.ok(result);
  assert.equal(result.next, "/invitation");
  assert.equal(await mfa.finishChallenge(challenge, code), null);
  const factor = await db.authAuthenticator.findUniqueOrThrow({ where: { accountId: owner.id } });
  assert.ok(!factor.secret.includes(view.secret));
  assert.ok(!factor.recoveryHashes.includes(view.codes[0]));
  const token = await auth.issueSession(result.account, result.method, result.verifiedAt);
  assert.ok(token);
  const session = await auth.verifyDatabaseSession(token);
  assert.ok(session?.emailVerified && session.mfaVerifiedAt);
  assert.equal(await mfa.verifySensitiveAction(session, code), false);
  await db.authAccount.update({ where: { id: owner.id }, data: { googleSubject: "google-owner", googleEmail: email } });
  const linked = await auth.authenticateGoogle("google-owner", email);
  assert.ok(linked);
  assert.equal(await auth.issueSession(linked, "google"), null);
  const second = await mfa.beginChallenge(linked, "google", "/");
  assert.equal((await mfa.challengeView(second))?.stage, "login");
  assert.equal(await mfa.finishChallenge(second, code), null);
  assert.equal(await emailOtp.sendEmailCode(email, "reset", "en", sender, new Date(Date.now() + 65_000)), "sent");
  const newPassword = password + " next";
  assert.ok(await auth.resetPasswordWithCode(email, delivered, newPassword, newPassword));
  assert.equal(await auth.verifyDatabaseSession(token), null);
  assert.equal(await mfa.challengeView(second), null);
  const fresh = await auth.authenticateAccount(email, newPassword);
  assert.ok(fresh);
  const recovery = await mfa.beginChallenge(fresh, "password", "/");
  assert.equal((await mfa.challengeView(recovery))?.stage, "login");
  assert.equal(await mfa.recoverChallenge(recovery, view.codes[0]), false);
  assert.equal(await mfa.confirmRecoveryEmail(recovery, delivered), false);
  const { createHash } = await import("node:crypto");
  const scope = createHash("sha256").update(recovery).digest("hex");
  assert.equal(await emailOtp.sendEmailCode(email, `recover:${scope}`, "en", sender, new Date(Date.now() + 130_000)), "sent");
  const other = await mfa.beginChallenge(fresh, "password", "/");
  assert.equal(await mfa.confirmRecoveryEmail(other, delivered), false);
  assert.equal(await mfa.confirmRecoveryEmail(recovery, delivered), true);
  assert.equal(await mfa.confirmRecoveryEmail(recovery, delivered), false);
  assert.equal(await mfa.recoverChallenge(other, view.codes[0]), false);
  assert.equal(await mfa.recoverChallenge(recovery, "invalid"), false);
  assert.ok(await mfa.recoverChallenge(recovery, view.codes[0]));
  assert.equal(await mfa.recoverChallenge(recovery, view.codes[0]), false);
  const replacement = await mfa.challengeView(recovery);
  assert.ok(replacement?.stage === "setup");
  assert.notEqual(replacement.secret, view.secret);
  const replaced = await mfa.finishChallenge(recovery, mfa.authenticator(replacement.secret, email).generate());
  assert.ok(replaced);
  const next = await mfa.beginChallenge(replaced.account, "password", "/");
  assert.equal(await mfa.recoverChallenge(next, view.codes[0]), false);
  for (let attempt = 1; attempt <= 4; attempt++) assert.equal(await mfa.finishChallenge(next, "bad"), null);
  assert.equal(await mfa.challengeView(next), null);
});

test("expired or forged challenges never reveal setup data", async () => {
  assert.equal(await mfa.challengeView("x".repeat(43)), null);
  const owner = await auth.getOwner();
  assert.ok(owner);
  const token = await mfa.beginChallenge({ ...owner, workspaceId: "owner" }, "password", "/");
  await db.authChallenge.updateMany({ data: { expiresAt: new Date(0) } });
  assert.equal(await mfa.challengeView(token), null);
  assert.equal(await mfa.finishChallenge(token, "000000"), null);
});
