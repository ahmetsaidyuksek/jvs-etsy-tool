import assert from "node:assert/strict";
import test from "node:test";
import { databaseTarget } from "./database-target";

const temp = () => "file:temporary.db";
const production = {
  VERCEL_ENV: "production", DATABASE_URL: "libsql://live.turso.io", TURSO_AUTH_TOKEN: "mock-live",
};
const preview = { ...production, VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "preview" };
const staging = {
  ...preview, PREVIEW_TURSO_DATABASE_URL: "libsql://etsy-tool-preview-example.turso.io", PREVIEW_TURSO_AUTH_TOKEN: "mock-stage",
};

test("preview never falls back to production and feature branches use a temporary file", () => {
  assert.throws(() => databaseTarget(preview, temp));
  assert.deepEqual(databaseTarget(staging, temp), { url: staging.PREVIEW_TURSO_DATABASE_URL, authToken: "mock-stage" });
  const regional = "libsql://etsy-tool-preview-example.aws-eu-west-1.turso.io";
  assert.equal(databaseTarget({ ...staging, PREVIEW_TURSO_DATABASE_URL: regional }, temp).url, regional);
  assert.throws(() => databaseTarget({ ...staging, PREVIEW_TURSO_DATABASE_URL: regional + ".example.org" }, temp));
  assert.deepEqual(databaseTarget({ ...staging, VERCEL_GIT_COMMIT_REF: "feature/a" }, temp), { url: temp() });
  assert.throws(() => databaseTarget({ ...staging, PREVIEW_TURSO_AUTH_TOKEN: "" }, temp));
  assert.throws(() => databaseTarget({ ...staging, PREVIEW_TURSO_DATABASE_URL: production.DATABASE_URL }, temp));
  assert.throws(() => databaseTarget({ ...staging, DATABASE_URL: staging.PREVIEW_TURSO_DATABASE_URL }, temp));
});

test("local and production database configurations cannot silently swap", () => {
  assert.deepEqual(databaseTarget({}, temp), { url: "file:./dev.db" });
  assert.throws(() => databaseTarget({ ...production, VERCEL_ENV: "development" }, temp));
  assert.throws(() => databaseTarget({ VERCEL_ENV: "production" }, temp));
  assert.deepEqual(databaseTarget(production, temp), { url: production.DATABASE_URL, authToken: "mock-live" });
});
