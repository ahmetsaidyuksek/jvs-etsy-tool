import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { authKey } from "@/lib/session-token";
import type { AuthSession } from "@/lib/auth/store";
import { isShopId } from "./workspace-shop";
import type { EtsyShop, EtsyUser } from "./types";

export const ETSY_FLOW_COOKIE = "etsy_oauth";
export const ETSY_FLOW_PATH = "/api/etsy";
const issuer = "jvs-etsy-connection";
const audience = "jvs-etsy-flow-v1";
type Principal = Pick<AuthSession, "accountId" | "workspaceId" | "tokenHash" | "legacyAccess">;
export type EtsyFlowMode = "legacy" | "managed";
export type EtsyFlowDestination = "shops" | "settings";
type Config = { clientId: string; redirectUri: string; scopes: string[] };
type EtsyFlow = {
  state: string; verifier: string; accountId: string; workspaceId: string; sessionHash: string;
  mode: EtsyFlowMode; destination: EtsyFlowDestination; expectedShopId: string | null;
};
const opaque = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
function equal(a: string,b: string) {
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length && timingSafeEqual(x,y);
}
export function validEtsyRedirect(redirectUri: string, origin: string) {
  try {
    const url = new URL(redirectUri);
    return url.origin===origin && url.pathname===ETSY_FLOW_PATH+"/callback" && !url.search && !url.hash &&
      !url.username && !url.password && (url.protocol==="https:" ||
        (process.env.NODE_ENV!=="production" && url.protocol==="http:" && ["localhost","127.0.0.1"].includes(url.hostname)));
  } catch { return false; }
}
export async function beginEtsyFlow(config: Config, principal: Principal, mode: EtsyFlowMode, destination: EtsyFlowDestination, expectedShopId: string | null) {
  const key = await authKey("etsy-shop-flow");
  if (!key || (mode==="legacy" && !principal.legacyAccess) || (expectedShopId!==null && !isShopId(expectedShopId))) throw new Error("Etsy flow unavailable");
  const flow: EtsyFlow={state:randomBytes(32).toString("base64url"),verifier:randomBytes(32).toString("base64url"),
    accountId:principal.accountId,workspaceId:principal.workspaceId,sessionHash:principal.tokenHash,mode,destination,expectedShopId};
  const encrypted=await new EncryptJWT(flow).setProtectedHeader({alg:"dir",enc:"A256GCM"}).setIssuer(issuer).setAudience(audience)
    .setIssuedAt().setExpirationTime("10m").encrypt(key);
  const url=new URL("https://www.etsy.com/oauth/connect");
  url.searchParams.set("response_type","code"); url.searchParams.set("client_id",config.clientId); url.searchParams.set("redirect_uri",config.redirectUri);
  url.searchParams.set("state",flow.state); url.searchParams.set("code_challenge",createHash("sha256").update(flow.verifier).digest("base64url"));
  url.searchParams.set("code_challenge_method","S256");
  // Etsy expects percent-encoded spaces in scope rather than plus signs.
  return { url:url.toString()+"&scope="+config.scopes.join("%20"), encrypted };
}
export async function readEtsyFlow(cookie: string | undefined,state: string | null,principal: Principal): Promise<EtsyFlow|null> {
  if (!cookie || cookie.length>4000 || !opaque(state)) return null;
  const key=await authKey("etsy-shop-flow"); if(!key)return null;
  try {
    const {payload}=await jwtDecrypt(cookie,key,{issuer,audience,keyManagementAlgorithms:["dir"],contentEncryptionAlgorithms:["A256GCM"],
      maxTokenAge:"10m",requiredClaims:["iat","exp"]});
    if(!opaque(payload.state)||!equal(payload.state,state)||!opaque(payload.verifier)||
      payload.accountId!==principal.accountId||payload.workspaceId!==principal.workspaceId||typeof payload.sessionHash!=="string"||
      !equal(payload.sessionHash,principal.tokenHash)||(payload.mode!=="legacy"&&payload.mode!=="managed")||
      (payload.mode==="legacy"&&!principal.legacyAccess)||(payload.destination!=="shops"&&payload.destination!=="settings")||
      (payload.mode==="managed"&&payload.destination!=="shops")||(payload.expectedShopId!==null&&!isShopId(payload.expectedShopId)))return null;
    return payload as unknown as EtsyFlow;
  } catch { return null; }
}
/** Identity comes from Etsy's authenticated user endpoint and the returned shop.
 * Reject a different shop on reconnect, and reject mismatched Etsy owners. */
export function verifiedEtsyIdentity(me: EtsyUser, shop: EtsyShop, expectedShopId: string | null) {
  const etsyShopId=String(me.shop_id??""),etsyUserId=String(me.user_id);
  if(!isShopId(etsyShopId)||!isShopId(etsyUserId)||String(shop.shop_id)!==etsyShopId||String(shop.user_id)!==etsyUserId||
    typeof shop.shop_name!=="string"||!shop.shop_name.trim()||(expectedShopId!==null&&expectedShopId!==etsyShopId))return null;
  return {etsyShopId,etsyUserId,name:shop.shop_name};
}
