import "server-only";
import { isDeepStrictEqual } from "node:util";
import { gunzipSync } from "node:zlib";
import { platformPrisma } from "@/lib/db";
import { decryptBackup } from "./crypto";
import { BACKUP_FORMAT_VERSION, MAX_BACKUP_JSON_BYTES, type BackupField, type BackupFile } from "./format";
import { SELLER_TABLES } from "./policy";
import { appliedMigrations, backupWorkspace, checkSellerLinks, checkSellerRow, workspaceScope, sellerTable } from "./snapshot";

function decodeField(type: string, value: unknown) {
  if (value === null) return null; // Required columns are enforced by Prisma and the database.
  if (type === "String" && typeof value === "string") return value;
  if (type === "Boolean" && typeof value === "boolean") return value;
  if (type === "Int" && typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (type === "Float" && typeof value === "number" && Number.isFinite(value)) return value;
  if (type === "BigInt" && typeof value === "string" && /^-?\d{1,19}$/.test(value)) return BigInt(value);
  if (type === "DateTime" && typeof value === "string" && new Date(value).toISOString() === value) {
    return new Date(value);
  }
  throw new Error("Invalid backup value");
}

function decodeRow(row: Record<string, unknown>, fields: BackupField[]) {
  if (!row || typeof row !== "object" || Array.isArray(row) || Object.keys(row).length !== fields.length) {
    throw new Error("Invalid backup row");
  }
  return Object.fromEntries(fields.map(({ name, type }) => [name, decodeField(type, row[name])]));
}

// Internal recovery on a platform-provisioned empty target. No route, user-supplied
// workspace, account creation, overwrites, connection changes or external API calls.
export async function restoreEmptySellerBackup(encrypted: Uint8Array) {
  const workspaceId = await backupWorkspace();
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("Missing recovery secret");
  const compressed = decryptBackup(encrypted, secret);
  const file: BackupFile = JSON.parse(gunzipSync(compressed, { maxOutputLength: MAX_BACKUP_JSON_BYTES }).toString("utf8"));
  if (file?.format !== "etsy-backup" || file.version !== BACKUP_FORMAT_VERSION ||
      !isDeepStrictEqual(Object.keys(file.tables).sort(), [...SELLER_TABLES].sort())) {
    throw new Error("Unsupported or incomplete seller backup");
  }
  const migrations = await appliedMigrations();
  if (!migrations.length || !isDeepStrictEqual(file.migrations, migrations)) {
    throw new Error("Backup schema history mismatch");
  }
  return platformPrisma.$transaction(async tx => {
    const target = await workspaceScope(tx, workspaceId);
    if (!isDeepStrictEqual(file.scope, target)) throw new Error("Backup workspace or shop mismatch");
    await checkSellerLinks(tx, file.tables, target);
    let restored = 0;
    for (const name of SELLER_TABLES) {
      const { delegate, fields, where } = sellerTable(tx, name, target);
      const table = file.tables[name];
      if (!isDeepStrictEqual(fields, table.fields) || !Array.isArray(table.rows)) {
        throw new Error(`Invalid backup schema for ${name}`);
      }
      if (await delegate.count({ where })) throw new Error("Recovery target is not empty");
      for (let start = 0; start < table.rows.length; start += 100) {
        const data = table.rows.slice(start, start + 100).map(row => {
          checkSellerRow(name, row, target);
          return decodeRow(row, fields);
        });
        const result = await delegate.createMany({ data });
        if (result.count !== data.length) throw new Error("Incomplete recovery");
        restored += result.count;
      }
    }
    return { restored };
  }, { timeout: 60_000 });
}
