import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 2 ** 17;
const r = 8;
const p = 1;
const KEY_LENGTH = 64;
const MAX_BYTES = 1024;
const DUMMY_SALT = Buffer.alloc(16, 0x42);
const DUMMY_KEY = Buffer.alloc(KEY_LENGTH);

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { N, r, p, maxmem: 192 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export function validPassword(password: unknown): password is string {
  return typeof password === "string" && [...password].length >= 15 &&
    [...password].length <= 128 && Buffer.byteLength(password, "utf8") <= MAX_BYTES;
}

export function validLoginPassword(password: unknown): password is string {
  return typeof password === "string" && password.length > 0 && Buffer.byteLength(password, "utf8") <= MAX_BYTES;
}

export function normalizeEmail(email: unknown): string | null {
  if (typeof email !== "string") return null;
  const normalized = email.trim().toLowerCase();
  return normalized.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

export async function hashPassword(password: string): Promise<string> {
  if (!validPassword(password)) throw new Error("Invalid password length");
  return hashBootstrapPassword(password);
}

/** Prior owner password is already proven; retain it for first normal sign-in only. */
export async function hashBootstrapPassword(password: string): Promise<string> {
  if (!validLoginPassword(password)) throw new Error("Invalid password");
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return ["scrypt-v1", salt.toString("base64url"), hash.toString("base64url")].join(":");
}

/** Unknown accounts still do the same memory-hard computation. */
export async function verifyPassword(password: string, encoded: string | null): Promise<boolean> {
  if (!validLoginPassword(password)) return false;
  const parts = (encoded ?? "").split(":");
  const salt = Buffer.from(parts[1] ?? "", "base64url");
  const expected = Buffer.from(parts[2] ?? "", "base64url");
  const valid = parts.length === 3 && parts[0] === "scrypt-v1" && salt.length === 16 && expected.length === KEY_LENGTH;
  const actual = await derive(password, valid ? salt : DUMMY_SALT);
  return timingSafeEqual(actual, valid ? expected : DUMMY_KEY) && valid;
}

/** Temporary setup proof only: never a normal login method. */
export function verifyBootstrapPassword(password: unknown): boolean {
  const expected = process.env.APP_PASSWORD;
  if (!expected || !validLoginPassword(password)) return false;
  return timingSafeEqual(createHash("sha256").update(password).digest(), createHash("sha256").update(expected).digest());
}
