import { createClient } from "@libsql/client";
import { databaseTarget } from "../src/lib/database-target.ts";

// Run manually with Preview credentials only. Never import production data.
const { PREVIEW_TURSO_DATABASE_URL, PREVIEW_TURSO_AUTH_TOKEN } = process.env;
if (process.env.VERCEL_ENV === "production" || process.env.TURSO_AUTH_TOKEN ||
    (process.env.VERCEL_GIT_COMMIT_REF && process.env.VERCEL_GIT_COMMIT_REF !== "preview")) {
  throw new Error("Refusing to migrate outside the staging context");
}
const target = databaseTarget({
  VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "preview",
  PREVIEW_TURSO_DATABASE_URL, PREVIEW_TURSO_AUTH_TOKEN, DATABASE_URL: process.env.DATABASE_URL,
}, () => { throw new Error("Expected a remote staging database"); });
const client = createClient(target);
try {
  const { rows } = await client.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'libsql_%'"
  );
  if (rows.length && !rows.some(row => row.name === "_app_migrations")) {
    throw new Error("Existing database has no migration history. Inspect before proceeding.");
  }
  console.log("Staging schema inspected. Table count:", rows.length);
} finally {
  client.close();
}
if (process.argv.includes("--apply")) {
  process.env.DATABASE_URL = target.url;
  process.env.TURSO_AUTH_TOKEN = target.authToken;
  await import("./turso-migrate.mjs");
}
