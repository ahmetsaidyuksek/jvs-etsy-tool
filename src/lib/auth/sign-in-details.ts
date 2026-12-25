import "server-only";
import { isIP } from "node:net";
import { userAgentFromString } from "next/server";
import { encrypt, decrypt } from "@/lib/crypto";

type RequestHeaders = Pick<Headers, "get">;
type Device = "phone" | "tablet" | "computer";
type Network = { ip: string | null; city: string | null; country: string | null };
export type SignInDetails = Network & { deviceType: Device | null; osName: string | null; browserName: string | null };

function cityName(raw: string | null) {
  if (!raw || raw.length > 512) return null;
  try {
    const value = decodeURIComponent(raw).trim();
    return /^[\p{L}\p{M}\p{N} .,'’()-]{1,100}$/u.test(value) ? value : null;
  } catch { return null; }
}

// Sign-in metadata is for display only. Never persist the raw user agent or
// accept arbitrary location/forwarding headers from a non-Vercel server.
export function signInDetails(headers: RequestHeaders, onVercel = process.env.VERCEL === "1"): SignInDetails {
  const agent = userAgentFromString((headers.get("user-agent") ?? "").slice(0, 512));
  const osName = agent.os.name === "Mac OS" ? "macOS" : agent.os.name ?? null;
  const browserName = agent.browser.name?.replace(/^Mobile /, "") ?? null;
  const type = agent.device.type;
  const deviceType = type === "mobile" ? "phone" : type === "tablet" ? "tablet" :
    !type && osName && !agent.isBot && !["iOS","Android"].includes(osName) ? "computer" : null;
  const address = onVercel ? headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() : null;
  const code = onVercel ? headers.get("x-vercel-ip-country")?.toUpperCase() : null;
  return {
    deviceType, osName, browserName,
    ip: address && isIP(address) ? address : null,
    city: onVercel ? cityName(headers.get("x-vercel-ip-city")) : null,
    country: code && /^[A-Z]{2}$/.test(code) && !["XX","ZZ"].includes(code) ? code : null,
  };
}

export function signInColumns(details?: SignInDetails) {
  if (!details) return {};
  const { deviceType, osName, browserName, ip, city, country } = details;
  const signInNetwork = ip || city || country ? encrypt(JSON.stringify({ ip, city, country })) : null;
  return { deviceType, osName, browserName, signInNetwork };
}

export function readNetwork(value: string | null): Network {
  if (value) {
    try {
      const { ip, city, country } = JSON.parse(decrypt(value));
      return { ip, city, country };
    } catch { /* Missing details must not prevent revocation. */ }
  }
  return { ip:null, city:null, country:null };
}
