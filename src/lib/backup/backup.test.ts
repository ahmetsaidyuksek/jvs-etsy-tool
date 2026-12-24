import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { backupFileName, backupStamp, buildBackup, selectBackupsToDelete, serializeValue } from "./format";
import { decryptBackup, encryptBackup } from "./crypto";

const scope = {
  environment: "preview" as const, workspaceId: "owner", workspaceCreatedAt: "1970-01-01T00:00:00.000Z",
  shops: [], legacyShopId: null,
};

test("serializeValue: Date/bayt/BigInt", () => {
  assert.equal(serializeValue(new Date("2026-01-02T03:04:05Z")), "2026-01-02T03:04:05.000Z");
  assert.equal(serializeValue(Buffer.from("hi")), "aGk=");
  assert.equal(serializeValue(new Uint8Array([1, 2])), "AQI=");
  assert.equal(serializeValue(BigInt(10)), "10");
  assert.equal(serializeValue(undefined), null);
  assert.equal(serializeValue(5), 5);
});

test("buildBackup + dosya adi", () => {
  const d = new Date("2026-11-23T04:05:00Z");
  assert.equal(backupStamp(d), "2026-11-23-0405");
  assert.equal(backupFileName(d, scope), "etsy-yedek-v3-preview-owner-0-2026-11-23-0405.json.gz.enc");
  const b = buildBackup({
    scope, omittedSettings: 0,
    createdAt: d,
    migrations: ["a"],
    tables: { B: { fields: [], rows: [{ x: d }] }, A: { fields: [], rows: [] } },
  });
  assert.deepEqual(Object.keys(b.tables), ["A", "B"]);
  assert.equal(b.tables.B.rows[0].x, d.toISOString());
  assert.equal(b.version, 3);
  assert.deepEqual(b.scope, scope);
});

test("saklama: en yeni 8 kalir, yedek olmayanlara dokunulmaz", () => {
  const mk = (i: number) => ({ name: backupFileName(new Date(Date.UTC(2026, 10, i, 4)), scope) });
  const files = [
    ...Array.from({ length: 11 }, (_, i) => mk(i + 1)), { name: "notlar.txt" },
    { name: "etsy-yedek-2026-11-01-0400.json.gz.enc" },
    { name: "pending-" + mk(1).name },
    { name: backupFileName(new Date(0), { ...scope, environment: "production" }) },
    { name: backupFileName(new Date(0), { ...scope, workspaceId: "other" }) },
    { name: backupFileName(new Date(0), { ...scope, workspaceCreatedAt: new Date(1).toISOString() }) },
  ];
  const del = selectBackupsToDelete(files, scope);
  assert.deepEqual(del.map((f) => f.name), [mk(3).name, mk(2).name, mk(1).name]);
  assert.equal(selectBackupsToDelete(files.slice(0, 5), scope).length, 0);
});

test("sifreleme gidis-donus ve hatalar", () => {
  const secret = "gizli-anahtar-1234567890";
  const plain = gzipSync(Buffer.from('{"a":1}'));
  const enc = encryptBackup(plain, secret);
  assert.deepEqual(decryptBackup(enc, secret), plain);
  assert.throws(() => decryptBackup(enc, "baska"), /Decryption failed/);
  const bad = Buffer.from(enc);
  bad[bad.length - 1] ^= 1;
  assert.throws(() => decryptBackup(bad, secret));
  assert.throws(() => decryptBackup(Buffer.from("xxxx"), "k"));
});

test("scripts/decrypt-backup.mjs ayni bicimi cozer", () => {
  const secret = "s3cret-s3cret-s3cret";
  const dir = mkdtempSync(join(tmpdir(), "bk-"));
  const f = join(dir, "etsy-yedek-2026-11-23-0400.json.gz.enc");
  writeFileSync(f, encryptBackup(gzipSync(Buffer.from('{"ok":true}')), secret));
  execFileSync(process.execPath, [join(process.cwd(), "scripts", "decrypt-backup.mjs"), f], {
    env: { ...process.env, SESSION_SECRET: secret },
  });
  assert.equal(readFileSync(join(dir, "etsy-yedek-2026-11-23-0400.json"), "utf8"), '{"ok":true}');
});
