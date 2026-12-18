import "server-only";
import { headers } from "next/headers";

/** Isteğin gerçek kaynağı: tarayıcı POST'unun Origin başlığı, yoksa host/proto. */
export async function requestOrigin(): Promise<string | null> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin && origin !== "null") {
    try {
      return new URL(origin).origin;
    } catch {
      // Host'tan türetilir.
    }
  }
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? (/^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/** İstemcinin bildirdiği origin gerçek istek kaynağıyla eşleşmeli. */
export async function verifiedOrigin(claimedRaw: string): Promise<{ ok: true; origin: string } | { ok: false; error: string }> {
  const origin = await requestOrigin();
  if (!origin) return { ok: false, error: "Could not determine request origin." };
  let claimed: string;
  try {
    claimed = new URL(claimedRaw).origin;
  } catch {
    return { ok: false, error: "Invalid request origin." };
  }
  if (claimed !== origin) return { ok: false, error: "Request origin mismatch." };
  return { ok: true, origin };
}
