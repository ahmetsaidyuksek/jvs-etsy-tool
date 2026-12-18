import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// Drive yedegi sifreleme: AES-256-GCM, anahtar SESSION_SECRET'ten HKDF-SHA256 ile (sabit etiket "backup-v1").
// Dosya: MAGIC(4) | version(1) | iv(12) | tag(16) | ciphertext. scripts/decrypt-backup.mjs ayni bicimi cozer.

export const MAGIC = Buffer.from("EBK1", "ascii");
export const ENC_VERSION = 1;
const SALT_LABEL = "backup-v1";
const HEADER_LEN = MAGIC.length + 1 + 12 + 16;

function deriveKey(secret: string): Buffer {
  if (!secret) throw new Error("SESSION_SECRET required.");
  return Buffer.from(hkdfSync("sha256", secret, SALT_LABEL, "etsy-backup-aes-256-gcm", 32));
}

export function encryptBackup(plain: Uint8Array, secret: string, iv: Buffer = randomBytes(12)): Buffer {
  const cipher = createCipheriv("aes-256-gcm", deriveKey(secret), iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, Buffer.from([ENC_VERSION]), iv, cipher.getAuthTag(), ct]);
}

export function decryptBackup(data: Uint8Array, secret: string): Buffer {
  const buf = Buffer.from(data);
  if (buf.length < HEADER_LEN || !buf.subarray(0, 4).equals(MAGIC)) throw new Error("Invalid backup file header.");
  if (buf[4] !== ENC_VERSION) throw new Error(`Unsupported version: ${buf[4]}`);
  const iv = buf.subarray(5, 17);
  const tag = buf.subarray(17, 33);
  const decipher = createDecipheriv("aes-256-gcm", deriveKey(secret), iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(buf.subarray(33)), decipher.final()]);
  } catch {
    throw new Error("Decryption failed. Check SESSION_SECRET and the file integrity.");
  }
}
