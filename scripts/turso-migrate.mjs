// Prisma migration'larini Turso (libSQL) veritabanina uygular.
// Prisma `migrate deploy` libsql:// adreslerini desteklemedigi icin bu betik kullanilir.
// Uygulanan migration'lar `_app_migrations` tablosunda tutulur; tekrar calistirmak guvenlidir.
//
// Kullanim (PowerShell):
//   $env:DATABASE_URL="libsql://..."; $env:TURSO_AUTH_TOKEN="..."; node scripts/turso-migrate.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";

const url = process.env.DATABASE_URL;
if (!url || !url.startsWith("libsql://")) {
  console.error("DATABASE_URL bir Turso adresi (libsql://...) olmali.");
  process.exit(1);
}
const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "prisma", "migrations");

(async () => {
  await client.execute("create table if not exists _app_migrations (name text primary key, applied_at text not null)");
  const done = new Set((await client.execute("select name from _app_migrations")).rows.map((r) => r.name));
  const migrations = fs
    .readdirSync(dir)
    .filter((d) => fs.statSync(path.join(dir, d)).isDirectory())
    .sort();
  let applied = 0;
  for (const name of migrations) {
    if (done.has(name)) continue;
    // The staging runner owns these Preview-only migrations. Production must skip it.
    if (["20270115000000_preview_shop_roles", "20270116000000_preview_session_details"].includes(name) &&
        !(process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "preview")) continue;
    await client.executeMultiple(fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8"));
    await client.execute({
      sql: "insert into _app_migrations (name, applied_at) values (?, ?)",
      args: [name, new Date().toISOString()],
    });
    console.log("uygulandi:", name);
    applied++;
  }
  console.log(applied ? `${applied} migration uygulandi.` : "Veritabani guncel.");
})().catch((e) => {
  console.error("Hata:", e.message);
  process.exit(1);
});
