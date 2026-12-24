import { NextResponse } from "next/server";
import { requireAccountSession } from "@/lib/auth";
import { ETSY_SCOPES, getLegacyConnectionStatus } from "@/lib/etsy";
import { listWorkspaceShops } from "@/lib/etsy/shop-registry";
import { currentShopState } from "@/lib/etsy/shop-view";
import { beginEtsyFlow, ETSY_FLOW_COOKIE, ETSY_FLOW_PATH, type EtsyFlowMode, validEtsyRedirect } from "@/lib/etsy/oauth-flow";

export async function GET(request: Request) {
  const session=await requireAccountSession();
  const url=new URL(request.url), origin=url.origin;
  const manage=url.searchParams.get("mode")==="manage"||!session.legacyAccess;
  if(!manage && !(await currentShopState(session)).view.legacyBusiness)return NextResponse.redirect(new URL("/shops?unavailable=1",origin));
  const destination=manage?"shops":"settings";
  const fail=(error:string)=>NextResponse.redirect(new URL("/"+destination+"?error="+error,origin));
  const redirectUri=process.env.ETSY_REDIRECT_URI, clientId=process.env.ETSY_API_KEY;
  if(!redirectUri||!clientId||!validEtsyRedirect(redirectUri,origin)) return fail("config");
  let mode: EtsyFlowMode="legacy",expectedShopId:string|null=null;
  try {
    if(manage) {
      const shops=await listWorkspaceShops(session);
      const recordId=url.searchParams.get("shop");
      if(recordId) {
        const selected=shops.find(shop=>shop.id===recordId);
        if(!selected||selected.source!=="legacy"&&selected.source!=="managed")return fail("unavailable");
        mode=selected.source==="legacy"?"legacy":"managed";
        if(mode==="legacy"&&!session.legacyAccess)return fail("unavailable");
        expectedShopId=selected.etsyShopId;
      } else if(!session.legacyAccess||shops.some(shop=>shop.source==="legacy")) {
        mode="managed";
      } else {
        // The first owner connection remains the original business shop.
        // Old data may not be silently attributed to another Etsy identity.
        expectedShopId=(await getLegacyConnectionStatus()).boundShopId;
      }
    } else {
      if(!session.legacyAccess)return fail("unavailable");
      expectedShopId=(await getLegacyConnectionStatus()).boundShopId;
    }
    const flow=await beginEtsyFlow({clientId,redirectUri,scopes:ETSY_SCOPES},session,mode,destination,expectedShopId);
    const res=NextResponse.redirect(flow.url);
    res.cookies.set(ETSY_FLOW_COOKIE,flow.encrypted,{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:ETSY_FLOW_PATH,maxAge:600});
    return res;
  } catch { return fail("exchange"); }
}
