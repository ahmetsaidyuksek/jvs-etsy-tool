// Kullanim: SESSION_SECRET=... node scripts/decrypt-backup.mjs etsy-yedek-2026-11-23-0400.json.gz.enc
// Cikti: ayni ada .json (gzip acilir). src/lib/backup/crypto.ts ile ayni bicim.
import { createDecipheriv, hkdfSync } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const file = process.argv[2];
const secret = process.env.SESSION_SECRET;
if (!file || !secret) {
  console.error("Kullanım: SESSION_SECRET=... node scripts/decrypt-backup.mjs <dosya.json.gz.enc>");
  process.exit(1);
}
const buf = readFileSync(file);
if (buf.length < 33 || buf.subarray(0, 4).toString("ascii") !== "EBK1") {
  console.error("Geçersiz yedek dosyası.");
  process.exit(1);
}
if (buf[4] !== 1) {
  console.error(`Desteklenmeyen sürüm: ${buf[4]}`);
  process.exit(1);
}
const key = Buffer.from(hkdfSync("sha256", secret, "backup-v1", "etsy-backup-aes-256-gcm", 32));
const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(5, 17));
decipher.setAuthTag(buf.subarray(17, 33));
let plain;
try {
  plain = Buffer.concat([decipher.update(buf.subarray(33)), decipher.final()]);
} catch {
  console.error("Şifre çözülemedi: SESSION_SECRET yanlış ya da dosya bozuk.");
  process.exit(1);
}
const json = plain[0] === 0x1f && plain[1] === 0x8b ? gunzipSync(plain) : plain;
const out = file.replace(/(\.json)?(\.gz)?(\.enc)?$/, "") + ".json";
writeFileSync(out, json);
console.log(`Yazıldı: ${out} (${json.length} bayt)`);
