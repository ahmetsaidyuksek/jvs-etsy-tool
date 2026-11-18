import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_MAX_AGE,
  checkAdminPassword,
  isAdminConfigured,
  signAdminToken,
  verifyAdminToken,
} from "./session";

const PW = "correct-horse-battery";
const SECRET = "s".repeat(40);
const NOW = 1_700_000_000_000;

test("yapilandirma: kisa sifre veya kisa secret reddedilir", () => {
  assert.equal(isAdminConfigured(PW, SECRET), true);
  assert.equal(isAdminConfigured("short", SECRET), false);
  assert.equal(isAdminConfigured(undefined, SECRET), false);
  assert.equal(isAdminConfigured(PW, "kisa"), false);
  assert.equal(signAdminToken(NOW, "short", SECRET), null);
});

test("sifre karsilastirma", () => {
  assert.equal(checkAdminPassword(PW, PW, SECRET), true);
  assert.equal(checkAdminPassword("yanlis", PW, SECRET), false);
  assert.equal(checkAdminPassword("", PW, SECRET), false);
  assert.equal(checkAdminPassword("short", "short", SECRET), false);
});

test("token: gecerli, suresi dolmus, kurcalanmis", () => {
  const t = signAdminToken(NOW, PW, SECRET)!;
  assert.equal(verifyAdminToken(t, NOW + 1000, PW, SECRET), true);
  assert.equal(
    verifyAdminToken(t, NOW + (ADMIN_MAX_AGE + 5) * 1000, PW, SECRET),
    false,
  );
  const parts = t.split(".");
  parts[2] = String(Number(parts[2]) + 100000);
  assert.equal(verifyAdminToken(parts.join("."), NOW, PW, SECRET), false);
  assert.equal(verifyAdminToken(t + "x", NOW, PW, SECRET), false);
  assert.equal(verifyAdminToken("", NOW, PW, SECRET), false);
  assert.equal(verifyAdminToken(undefined, NOW, PW, SECRET), false);
});

test("token: farkli sifre/secret ile gecersiz; ana oturum JWT'si gecersiz", () => {
  const t = signAdminToken(NOW, PW, SECRET)!;
  assert.equal(verifyAdminToken(t, NOW, "another-password-12", SECRET), false);
  assert.equal(verifyAdminToken(t, NOW, PW, "z".repeat(40)), false);
  const jwtLike = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJvd25lciJ9.abc";
  assert.equal(verifyAdminToken(jwtLike, NOW, PW, SECRET), false);
});
