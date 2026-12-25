import "../../test-support/server-only-stub";
import { businessTest as test, seedBusinessScope } from "../../test-support/business-test";
import { createScratchDb } from "../../test-support/scratch-db";
import assert from "node:assert/strict";
import { after, before } from "node:test";

let scratch: Awaited<ReturnType<typeof createScratchDb>>;
let sessions: typeof import("./session-list");

before(async () => {
  scratch = await createScratchDb();
  process.env.DATABASE_URL = scratch.url;
  await seedBusinessScope();
  sessions = await import("./session-list");
});

after(async () => {
  await (await import("../db")).platformPrisma.$disconnect();
  scratch.cleanup();
});

test("personal sessions are projected, current first, and revoked sessions disappear", async () => {
  const { getBusinessScope } = await import("../business-scope");
  const { platformPrisma: db } = await import("../db");
  const { session } = await getBusinessScope();
  assert.ok(session);

  const { accountId, workspaceId, version, tokenHash } = session;
  const createdAt = new Date(Date.now() - 700_000);
  const expiresAt = new Date(Date.now() + 300_000);
  const lastActiveAt = new Date(Date.now() - 20_000);
  const own = { accountId, workspaceId, accountVersion: version, method: "password", createdAt, expiresAt };
  await db.authAccount.update({ where: { id: accountId }, data: { googleSubject: "private-google-identity" } });
  await db.authWorkspace.create({ data: { id: "other-workspace", name: "Different" } });
  await db.authAccount.create({ data: {
    id: "someone-else", email: "stranger@example.invalid", passwordHash: "fixture", emailVerifiedAt: new Date(),
    memberships: { create: { workspaceId: "other-workspace", role: "owner" } },
    sessions: { create: { tokenHash: "other-account-token", workspaceId: "other-workspace", accountVersion: 1, expiresAt, method: "password", mfaVerifiedAt: new Date() } },
  } });
  await db.authSession.update({ where: { tokenHash }, data: { mfaVerifiedAt: new Date(), lastActiveAt: null } });
  await db.authSession.createMany({ data: [
    { ...own, tokenHash: "second-sign-in", method: "google", mfaVerifiedAt: new Date(), lastActiveAt },
    { ...own, tokenHash: "expired", expiresAt: new Date(0), mfaVerifiedAt: new Date() },
    { ...own, tokenHash: "wrong-version", accountVersion: version + 1, mfaVerifiedAt: new Date() },
    { ...own, tokenHash: "invalid-method", method: "unrecognized", mfaVerifiedAt: new Date() },
    { ...own, tokenHash: "different-workspace", workspaceId: "other-workspace", mfaVerifiedAt: new Date() },
  ] });
  const list = () => sessions.personalSessions(session);
  const rows = await list();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].current, true);
  assert.equal(rows[0].lastActiveAt, null);
  assert.ok(rows[1].ref && rows[1].ref!==rows[0].ref);
  assert.deepEqual(rows[1], { ref:rows[1].ref, device:null, os:null, browser:null, ip:null, city:null, country:null, current: false, method: "google", mfa: true, createdAt, expiresAt, lastActiveAt });
  assert.doesNotMatch(JSON.stringify(rows), /tokenHash|fixture|second-sign-in|private-google-identity|accountId|workspaceId|shopId/i);
  assert.deepEqual(await sessions.personalSessions({ ...session, tokenHash: "other-account-token" }), []);
  await db.authAccount.update({ where: { id: accountId }, data: { googleSubject: null } });
  assert.equal((await list()).length, 1);
  await db.authSession.create({ data: { ...own, tokenHash: "no-mfa" } });
  const previous = process.env.AUTH_MFA_REQUIRED;
  try {
    process.env.AUTH_MFA_REQUIRED = "1";
    assert.equal((await list()).length, 1);
    await db.authSession.update({ where: { tokenHash }, data: { mfaVerifiedAt: null } });
    assert.deepEqual(await list(), []);
    await db.authSession.update({ where: { tokenHash }, data: { mfaVerifiedAt: new Date() } });
  } finally {
    if (previous === undefined) delete process.env.AUTH_MFA_REQUIRED;
    else process.env.AUTH_MFA_REQUIRED = previous;
  }
  await db.authAccount.update({ where: { id: accountId }, data: { sessionVersion: version + 1 } });
  assert.deepEqual(await list(), []);
  await db.authAccount.update({ where: { id: accountId }, data: { sessionVersion: version } });
  await db.authSession.delete({ where: { tokenHash } });
  assert.deepEqual(await list(), []);
});
