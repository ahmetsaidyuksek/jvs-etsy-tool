// Test yardimcisi: gecici bir SQLite dosyasi olusturur ve prisma/migrations altindaki migration'lari uygular.
// Gercek dev.db'ye ya da Turso'ya dokunmaz. `upTo` verilirse (dahil) o migration'da durur.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";

const MIGRATIONS_DIR = path.join(process.cwd(), "prisma", "migrations");

export function listMigrations(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((d) => fs.statSync(path.join(MIGRATIONS_DIR, d)).isDirectory())
    .sort();
}

export async function applyMigrations(client: Client, names: string[]): Promise<void> {
  for (const name of names) {
    await client.executeMultiple(fs.readFileSync(path.join(MIGRATIONS_DIR, name, "migration.sql"), "utf8"));
  }
}

// libSQL parses file URLs as URIs; encode path segments (including # and %) before use.
export function scratchDbUrl(file: string): string {
  return `file:${file.split(path.sep).map(encodeURIComponent).join("/")}`;
}

export type ScratchDb = { url: string; file: string; client: Client; cleanup: () => void };

export async function createScratchDb(opts: { upTo?: string } = {}): Promise<ScratchDb> {
  // Test istemcisi ve uygulama aynı geçici dosyayı kullanmalı.
  if (process.env.VERCEL_ENV === "preview") delete process.env.VERCEL_ENV;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "etsy-scratch-"));
  const file = path.join(dir, "scratch.db");
  const url = scratchDbUrl(file);
  const client = createClient({ url });
  const all = listMigrations();
  const names = opts.upTo ? all.slice(0, all.indexOf(opts.upTo) + 1) : all;
  await applyMigrations(client, names);
  return {
    url,
    file,
    client,
    cleanup: () => {
      client.close();
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      } catch {
        // Windows dosyayi hala tutabilir; gecici dizin isletim sistemi tarafindan temizlenir
      }
    },
  };
}
