import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { authKey, SESSION_MAX_AGE } from "@/lib/session-token";
import type { AuthSession } from "@/lib/auth/store";
import { listWorkspaceShops } from "./shop-registry";

export const SHOP_VIEW_COOKIE = "jvs_shop_view";
export const ALL_SHOPS = "all";
type Shop = { id: string; source: string; archivedAt: Date | null };
type ShopView = { selectedId: string | null; legacyBusiness: boolean };
type Principal = Pick<AuthSession, "tokenHash" | "legacyAccess">;

// A preference is never an authorization grant. Revalidate against the active
// registry on every request, and never silently fall back to the primary shop.
export function resolveShopView(shops: Shop[], preference: string | undefined, legacyAccess: boolean): ShopView {
  if (preference === undefined) {
    const primary = legacyAccess ? shops.find(s => s.source === "legacy" && !s.archivedAt) : undefined;
    if (primary) return { selectedId: primary.id, legacyBusiness: true };
    // Keep the existing owner bootstrap/settings path before any shop is registered.
    if (legacyAccess && !shops.length) return { selectedId: null, legacyBusiness: true };
    return { selectedId: ALL_SHOPS, legacyBusiness: false };
  }
  const selected = shops.find(s => s.id === preference && !s.archivedAt);
  if (preference === ALL_SHOPS || !selected) return { selectedId: ALL_SHOPS, legacyBusiness: false };
  return { selectedId: selected.id, legacyBusiness: legacyAccess && selected.source === "legacy" };
}

export async function encodeShopView(session: Principal, selection: string) {
  const key = await authKey("shop-view-v1:" + session.tokenHash);
  if (!key) throw new Error("Authentication is not configured");
  return new SignJWT({ selection }).setProtectedHeader({ alg: "HS256" })
    .setIssuedAt().setExpirationTime(SESSION_MAX_AGE + "s").sign(key);
}

export async function decodeShopView(session: Principal, value: string | undefined): Promise<string | undefined> {
  if (value === undefined) return undefined;
  try {
    if (!value || value.length > 1200) return ALL_SHOPS;
    const key = await authKey("shop-view-v1:" + session.tokenHash);
    if (!key) return ALL_SHOPS;
    const { payload } = await jwtVerify(value, key, { algorithms: ["HS256"], requiredClaims: ["iat", "exp"], maxTokenAge: SESSION_MAX_AGE });
    return typeof payload.selection === "string" && payload.selection.length <= 128 ? payload.selection : ALL_SHOPS;
  } catch { return ALL_SHOPS; }
}

export async function readShopState(session: AuthSession, preferenceCookie: string | undefined) {
  const [shops, preference] = await Promise.all([listWorkspaceShops(session), decodeShopView(session, preferenceCookie)]);
  return { shops, view: resolveShopView(shops, preference, session.legacyAccess) };
}

export async function currentShopState(session: AuthSession) {
  return readShopState(session, (await cookies()).get(SHOP_VIEW_COOKIE)?.value);
}
