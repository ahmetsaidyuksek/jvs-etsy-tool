// Yedek: saf (DB'siz) mantik. Serilestirme, dosya adi, saklama secimi.

export const BACKUP_FORMAT_VERSION = 3;
export const MAX_BACKUP_JSON_BYTES = 128 * 1024 * 1024;
export const BACKUP_KEEP = 8;
export const BACKUP_FOLDER_NAME = "Backups";
export const BACKUP_FILE_PREFIX = "etsy-yedek-";

export type BackupField = { name: string; type: string };
export type BackupTable = { fields: BackupField[]; rows: Record<string, unknown>[] };
export type SellerScope = {
  environment: "development" | "preview" | "production";
  workspaceId: string;
  workspaceCreatedAt: string;
  legacyShopId: string | null;
  shops: { id: string; etsyShopId: string; source: string }[];
};
export type BackupFile = {
  format: "etsy-backup";
  version: number;
  scope: SellerScope;
  omittedSettings: number;
  createdAt: string;
  migrations: string[];
  tables: Record<string, BackupTable>;
};

/** Tarih/bayt/BigInt degerlerini JSON'a uygun hale getirir: Date -> ISO, bayt -> base64, BigInt -> metin. */
export function serializeValue(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Uint8Array) return Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64");
  if (v instanceof ArrayBuffer) return Buffer.from(v).toString("base64");
  if (typeof v === "object") {
    // Decimal vb. toJSON tasiyanlar
    const o = v as { toJSON?: () => unknown };
    if (typeof o.toJSON === "function") return o.toJSON();
    return String(v);
  }
  return v;
}

export function serializeRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[k] = serializeValue(v);
  return out;
}

export function buildBackup(args: {
  createdAt: Date;
  scope: SellerScope;
  omittedSettings: number;
  migrations: string[];
  tables: Record<string, { fields: BackupField[]; rows: Record<string, unknown>[] }>;
}): BackupFile {
  const tables: Record<string, BackupTable> = {};
  for (const name of Object.keys(args.tables).sort()) {
    const t = args.tables[name];
    tables[name] = { fields: t.fields, rows: t.rows.map(serializeRow) };
  }
  return {
    format: "etsy-backup",
    version: BACKUP_FORMAT_VERSION,
    scope: args.scope,
    omittedSettings: args.omittedSettings,
    createdAt: args.createdAt.toISOString(),
    migrations: args.migrations,
    tables,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `YYYY-MM-DD-HHmm` (UTC). */
export function backupStamp(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
}

function sellerPrefix(scope: SellerScope): string {
  return `${BACKUP_FILE_PREFIX}v${BACKUP_FORMAT_VERSION}-${scope.environment}-${scope.workspaceId}-${Date.parse(scope.workspaceCreatedAt)}-`;
}

export function backupFileName(d: Date, scope: SellerScope): string {
  return `${sellerPrefix(scope)}${backupStamp(d)}.json.gz.enc`;
}

/** Saklama: yedek adli dosyalari yeniden eskiye siralar, `keep` kadarini tutar, fazlasini dondurur. */
export function selectBackupsToDelete<T extends { name: string; modifiedTime?: string }>(
  files: T[], scope: SellerScope, keep = BACKUP_KEEP,
): T[] {
  const prefix = sellerPrefix(scope);
  const backups = files.filter(({ name }) =>
    name.startsWith(prefix) && /^\d{4}-\d{2}-\d{2}-\d{4}\.json\.gz\.enc$/.test(name.slice(prefix.length)),
  );
  // Ad zaman damgasi icerir; ayni adda modifiedTime ile ayristirilir.
  backups.sort((a, b) =>
    a.name === b.name ? (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? "") : b.name.localeCompare(a.name),
  );
  return backups.slice(Math.max(0, keep));
}
