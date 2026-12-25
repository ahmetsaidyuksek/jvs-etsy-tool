// This release changes only the staging schema, after Next has built successfully.
// Never run a general migration queue or fall back to a production credential.
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { databaseTarget } from "../src/lib/database-target.ts";

const env = process.env;
const migrations = ["20270113000000_business_scope", "20270114000000_shop_teams", "20270115000000_preview_shop_roles", "20270116000000_preview_session_details", "20270117000000_preview_account_phone"];
if (env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === "preview") {
  const target = databaseTarget(env, () => { throw new Error("A dedicated staging database is required"); });
  // Compare with the Preview function region without printing connection details.
  const region = /\.aws-((?:eu|us|ap|sa|ca|me|af)-(?:central|east|west|north|south|southeast|northeast|southwest|northwest)-\d)\.turso\.io$/i.exec(new URL(target.url).hostname);
  console.log("Preview database region:", region?.[1] ?? "not specified");
  const db = createClient(target);
  try {
    const tx = await db.transaction("write");
    try {
      const history = await tx.execute("SELECT name FROM _app_migrations");
      const versions = new Set(history.rows.map(row => row.name));
      for (const migration of migrations) {
        if (versions.has(migration)) continue;
        const sql = await readFile(new URL("../prisma/migrations/" + migration + "/migration.sql", import.meta.url), "utf8");
        if (!versions.has("20270112000000_workspace_shop_settings")) throw new Error("Unexpected staging schema");
        await tx.executeMultiple(sql);
        await tx.execute({
          sql: "INSERT INTO _app_migrations(name, applied_at) VALUES (?, ?)",
          args: [migration, new Date().toISOString()],
        });
      }
      await tx.commit();
      console.log("Preview business scope schema ready");
    } catch (error) {
      if (!tx.closed) await tx.rollback();
      throw error;
    }
  } finally {
    db.close();
  }
}
