type DatabaseEnv = Record<string, string | undefined>;

// Only non-staging previews use a disposable local copy.
export function databaseTarget(env: DatabaseEnv, temporaryUrl: () => string) {
  if (env.VERCEL_ENV === "preview") {
    const url = env.PREVIEW_TURSO_DATABASE_URL;
    const authToken = env.PREVIEW_TURSO_AUTH_TOKEN;
    if (env.VERCEL_GIT_COMMIT_REF !== "preview") {
      return { url: temporaryUrl() };
    }
    if (!url || !authToken?.trim() || !/^libsql:\/\/etsy-tool-preview(?:-[a-z0-9-]+)?(?:\.aws-[a-z0-9-]+)?\.turso\.io\/?$/i.test(url)) {
      throw new Error("Invalid staging Turso configuration");
    }
    if (env.DATABASE_URL && new URL(url).hostname === new URL(env.DATABASE_URL).hostname) {
      throw new Error("Staging cannot reuse DATABASE_URL");
    }
    return { url, authToken };
  }
  if (env.VERCEL_ENV === "production") {
    if (!env.DATABASE_URL?.startsWith("libsql://") || !env.TURSO_AUTH_TOKEN?.trim()) {
      throw new Error("Missing production Turso configuration");
    }
    return { url: env.DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN };
  }
  const url = env.DATABASE_URL || "file:./dev.db";
  if (!url.startsWith("file:")) throw new Error("Local development requires SQLite");
  return { url };
}
