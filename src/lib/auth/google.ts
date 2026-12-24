import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, EncryptJWT, jwtDecrypt, jwtVerify, type JWTVerifyGetKey } from "jose";
import { authKey } from "@/lib/session-token";
import { normalizeEmail } from "./password";

export const GOOGLE_FLOW_COOKIE = "jvs_google_signin";
export const GOOGLE_FLOW_PATH = "/api/auth/google";
const ISSUER = "jvs-google-signin";
const AUDIENCE = "jvs-google-flow-v1";
const random = () => randomBytes(32).toString("base64url");
const opaque = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s);

export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string };
export type GoogleFlow = {
  mode: "login" | "link";
  state: string;
  nonce: string;
  verifier: string;
  next: string;
  sessionHash: string | null;
};

export function getGoogleAuthConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_AUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_AUTH_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_AUTH_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) return null;
  try {
    const url = new URL(redirectUri);
    if (url.pathname !== GOOGLE_FLOW_PATH + "/callback" || url.search || url.hash || url.username || url.password ||
      (url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) return null;
    return { clientId, clientSecret, redirectUri };
  } catch { return null; }
}

function constantEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function beginGoogleFlow(config: GoogleConfig, mode: GoogleFlow["mode"], next: string, sessionHash: string | null) {
  const key = await authKey("google-flow");
  if (!key || (mode === "link" && !sessionHash)) throw new Error("Google login unavailable");
  const flow: GoogleFlow = { mode, state: random(), nonce: random(), verifier: random(), next, sessionHash };
  const encrypted = await new EncryptJWT(flow).setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuer(ISSUER).setAudience(AUDIENCE).setIssuedAt().setExpirationTime("10m").encrypt(key);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code",
    scope: "openid email", state: flow.state, nonce: flow.nonce,
    code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
    code_challenge_method: "S256", access_type: "online", prompt: "select_account",
  }).toString();
  return { url, encrypted };
}

export async function readGoogleFlow(cookie: string | undefined, state: string | null): Promise<GoogleFlow | null> {
  if (!cookie || cookie.length > 4000 || !state || !opaque(state)) return null;
  const key = await authKey("google-flow");
  if (!key) return null;
  try {
    const { payload } = await jwtDecrypt(cookie, key, { issuer: ISSUER, audience: AUDIENCE,
      keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"], maxTokenAge: "10m", requiredClaims: ["iat", "exp"] });
    if ((payload.mode !== "login" && payload.mode !== "link") || !opaque(payload.state) || !constantEqual(payload.state, state) ||
      !opaque(payload.nonce) || !opaque(payload.verifier) || typeof payload.next !== "string" ||
      (payload.mode === "link" && (typeof payload.sessionHash !== "string" || !/^[a-f0-9]{64}$/.test(payload.sessionHash))) ||
      (payload.mode === "login" && payload.sessionHash !== null)) return null;
    return payload as unknown as GoogleFlow;
  } catch { return null; }
}

const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"), { timeoutDuration: 8000 });

export async function verifyGoogleIdToken(idToken: string, clientId: string, nonce: string, getKey: JWTVerifyGetKey = jwks) {
  const { payload } = await jwtVerify(idToken, getKey, {
    issuer: ["https://accounts.google.com", "accounts.google.com"], audience: clientId, algorithms: ["RS256"],
    maxTokenAge: "10m", requiredClaims: ["sub", "iat", "exp", "nonce", "email", "email_verified"],
  });
  const email = normalizeEmail(payload.email);
  if (!email || payload.email_verified !== true || typeof payload.sub !== "string" || payload.sub.length < 1 ||
    payload.sub.length > 255 || typeof payload.nonce !== "string" || !constantEqual(payload.nonce, nonce) ||
    (payload.azp !== undefined && payload.azp !== clientId) ||
    (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId)) throw new Error("Invalid Google identity");
  return { subject: payload.sub, email };
}

export async function exchangeGoogleCode(config: GoogleConfig, flow: GoogleFlow, code: string) {
  if (!code || code.length > 2048) throw new Error("Invalid authorization code");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: config.clientId,
      client_secret: config.clientSecret, redirect_uri: config.redirectUri, code_verifier: flow.verifier }),
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Google token exchange failed");
  const data = await response.json() as { id_token?: unknown };
  if (typeof data.id_token !== "string") throw new Error("Missing Google identity token");
  // Access/refresh tokens are deliberately not persisted or used for Drive.
  return verifyGoogleIdToken(data.id_token, config.clientId, flow.nonce);
}
