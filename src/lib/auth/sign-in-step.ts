import "server-only";
import { EncryptJWT, jwtDecrypt } from "jose";
import { authKey } from "@/lib/session-token";
import type { PersonNames } from "./profile";

const purpose = "sign-in-step-v1";

type Flow = {
  email: string;
  revision: string;
  registration: boolean;
  invitation?: string;
  proof?: string;
  names?: PersonNames;
  stage: "code" | "names" | "password";
};

// Only server-issued state can advance a form. Never place a password or OTP in it.
export async function sealStep(flow: Flow) {
  const key = await authKey(purpose);
  if (!key) throw Error("Authentication unavailable");
  return new EncryptJWT(flow).setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(purpose).setIssuedAt().setExpirationTime("10m").encrypt(key);
}

export async function readStep(value: unknown, registration: boolean, revision: string, invitation?: string) {
  if (typeof value !== "string" || value.length > 4096) return null;
  const key = await authKey(purpose);
  if (!key) return null;
  try {
    const { payload } = await jwtDecrypt<Flow>(value, key, {
      audience: purpose, keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"],
      requiredClaims: ["iat", "exp"], maxTokenAge: 600,
    });
    if (payload.registration !== registration || payload.revision !== revision || payload.invitation !== invitation) return null;
    return payload;
  } catch { return null; }
}
