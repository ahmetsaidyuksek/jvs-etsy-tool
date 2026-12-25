import "server-only";
import {cache} from "react";
import type {Access} from "@/lib/team/access";
import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { authKey, SESSION_MAX_AGE } from "@/lib/session-token";
import type { AuthSession } from "@/lib/auth/store";
import { listWorkspaceShops } from "./shop-registry";
import { ownerKey, RECENT_SHOPS, recentShops } from "../owner-recent";

export const SHOP_VIEW_COOKIE = "jvs_shop_view";
export const ALL_SHOPS = "all";
type Shop = { id: string; source: string; archivedAt: Date | null };
export type ShopView = { shared?:Access; lostShared?:boolean; groupId?:string; groupName?:string; selectedId: string | null; legacyBusiness: boolean };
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
  const selected = shops.find(s => s.id === preference && !s.archivedAt && (s.source === "managed" || (s.source === "legacy" && legacyAccess)));
  if (preference === ALL_SHOPS) return { selectedId: ALL_SHOPS, legacyBusiness: false };
  if (!selected) return { selectedId: null, legacyBusiness: false };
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
    if (!value || value.length > 1200) return "";
    const key = await authKey("shop-view-v1:" + session.tokenHash);
    if (!key) return "";
    const { payload } = await jwtVerify(value, key, { algorithms: ["HS256"], requiredClaims: ["iat", "exp"], maxTokenAge: SESSION_MAX_AGE });
    return typeof payload.selection === "string" && payload.selection.length <= 167 ? payload.selection : "";
  } catch { return ""; }
}

export async function readShopState(session: AuthSession, preferenceCookie: string | undefined) {
  const [shops, preference] = await Promise.all([listWorkspaceShops(session), decodeShopView(session, preferenceCookie)]);
  if(preference?.startsWith("shared:")){
    const id=preference.slice(7);
    const {assignments}=await import("@/lib/team/access");
    const {platformPrisma}=await import("@/lib/db");
    const [shared]=id ? await assignments(platformPrisma,session,id) : [];
    const view:ShopView=shared ? {selectedId:id,legacyBusiness:false,shared} :
      {selectedId:null,legacyBusiness:false,lostShared:true};
    // Keep the owner's registry separate. It must never contain a delegated shop.
    return {shops,view};
  }
  if(preference?.startsWith("group:")){
    const {listShopGroups}=await import("@/lib/shop-groups");
    const group=(await listShopGroups(session.workspaceId)).find(g=>g.id===preference.slice(6));
    if(group) {
      const members=new Set(group.shopIds);
      return {shops:shops.filter(s=>members.has(s.id)),view:{groupId:group.id,groupName:group.name,selectedId:ALL_SHOPS,legacyBusiness:false} as ShopView};
    }
  }
  return { shops, view: resolveShopView(shops, preference, session.legacyAccess) };
}

// The browser receives only a digest, never the session token or its database key.
export function mutationScope(session: AuthSession, view: ShopView) {
  return createHash("sha256").update(JSON.stringify([session.tokenHash, session.workspaceId, view.selectedId, view.legacyBusiness, view.groupId,view.shared?.workspaceId,view.shared?.keys,view.shared?.isAdmin,view.lostShared])).digest("hex");
}

export async function assertMutationScope(session: AuthSession, view: ShopView) {
  const requestHeaders = await headers();
  const action = requestHeaders.has("next-action");
  const readScope = requestHeaders.get("x-jvs-scope");
  const scope = action ? requestHeaders.get("x-jvs-action-scope") ?? readScope : readScope;
  if ((action || scope !== null) && scope !== mutationScope(session, view)) {
    throw new Error("Shop selection changed");
  }
}

export const currentShopState=cache(async function currentShopState(session: AuthSession) {
  return readShopState(session, (await cookies()).get(SHOP_VIEW_COOKIE)?.value);
});

const LAST_SHOP_COOKIE="jvs_last_shop";
const cookieOptions={httpOnly:true,path:"/",sameSite:"lax" as const,secure:process.env.NODE_ENV==="production",maxAge:SESSION_MAX_AGE};
type Identity=Pick<AuthSession,"accountId"|"workspaceId">;
function preferenceCookie(identity:Identity){
  return LAST_SHOP_COOKIE+"_"+createHash("sha256").update(preferencePrincipal(identity).tokenHash).digest("hex").slice(0,24);
}
function preferencePrincipal(identity:Identity){
  // Separate from session-bound selection. This can only restore a preference.
  return {tokenHash:"last-shop:"+identity.accountId+":"+identity.workspaceId,legacyAccess:false};
}
export async function saveShopSelection(session:AuthSession,selection:string,sharedWorkspaceId?:string){
  const store=await cookies();
  store.set(SHOP_VIEW_COOKIE,await encodeShopView(session,selection),cookieOptions);
  store.set(preferenceCookie(session),await encodeShopView(preferencePrincipal(session),selection),cookieOptions);
  if(selection!==ALL_SHOPS && !selection.startsWith("group:") && (!selection.startsWith("shared:") || sharedWorkspaceId)){
    const key=ownerKey(session.accountId,sharedWorkspaceId??session.workspaceId);
    const recent=recentShops(store.get(RECENT_SHOPS)?.value);
    store.set(RECENT_SHOPS,recent.record(key,selection.replace(/^shared:/,"")),cookieOptions);
  }
}
export async function rememberedSelection(identity:Identity,value:string|undefined){
  return await decodeShopView(preferencePrincipal(identity),value) || undefined;
}
export async function restoreShopSelection(session:AuthSession){
  const store=await cookies();
  const last=await rememberedSelection(session,store.get(preferenceCookie(session))?.value ?? store.get(LAST_SHOP_COOKIE)?.value);
  if(!last)return false;
  const signed=await encodeShopView(session,last);
  const {view}=await readShopState(session,signed);
  if(!view.selectedId)return false;
  store.set(SHOP_VIEW_COOKIE,signed,cookieOptions);
  return true;
}
