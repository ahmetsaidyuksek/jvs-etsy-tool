import { after } from "next/server";
import { initializeTree } from "@/lib/drive/tree";
import { refreshShopSections } from "@/lib/sections/remote";
import { platformPrisma } from "@/lib/db";
import { NextResponse, type NextRequest } from "next/server";
import { logActivity } from "@/lib/activity/log";
import { requireAccountSession } from "@/lib/auth";
import { exchangeAuthorizationCode } from "@/lib/etsy/client";
import { createEphemeralClient, ETSY_SCOPES, saveConnection, WorkspaceShopError } from "@/lib/etsy";
import { readEtsyFlow, ETSY_FLOW_COOKIE, ETSY_FLOW_PATH, validEtsyRedirect, verifiedEtsyIdentity } from "@/lib/etsy/oauth-flow";
import { ShopAccessError, storeVerifiedShop } from "@/lib/etsy/shop-registry";

export async function GET(request: NextRequest) {
  const session=await requireAccountSession(),origin=request.nextUrl.origin, params=request.nextUrl.searchParams;
  const flow=await readEtsyFlow(request.cookies.get(ETSY_FLOW_COOKIE)?.value,params.get("state"),session);
  const destination=flow?.destination??"shops";
  const finish=(query:string)=>{
    const res=NextResponse.redirect(new URL("/"+destination+"?"+query,origin));
    res.cookies.delete({name:ETSY_FLOW_COOKIE,path:ETSY_FLOW_PATH});
    return res;
  };
  const fail=(code:string)=>finish("error="+encodeURIComponent(code));
  if(!flow)return fail("state");
  if(params.get("error"))return fail("denied");
  const code=params.get("code"),redirectUri=process.env.ETSY_REDIRECT_URI;
  if(!code||code.length>4096)return fail("state");
  if(!redirectUri||!validEtsyRedirect(redirectUri,origin))return fail("config");
  try {
    const tokens=await exchangeAuthorizationCode({code,codeVerifier:flow.verifier,redirectUri});
    const me=await createEphemeralClient(tokens,null).getMe();
    if(!me.shop_id)return fail("noShop");
    const shop=await createEphemeralClient(tokens,String(me.shop_id)).getShop();
    const identity=verifiedEtsyIdentity(me,shop,flow.expectedShopId);
    if(!identity)return fail("shopMismatch");
    // A failed first pull must not undo a verified connection. The Sections
    // screen retries it and continues to show any prior successful snapshot.
    const pull = async () => {
      const target = await platformPrisma.authWorkspaceShop.findFirstOrThrow({
        where: { workspaceId: session.workspaceId, etsyShopId: identity.etsyShopId, archivedAt: null },
        select: { id: true, etsyShopId: true },
      });
      await refreshShopSections(session.workspaceId, target, createEphemeralClient(tokens, identity.etsyShopId));
    };
    if(flow.mode==="legacy"){
      if(!session.legacyAccess)return fail("unavailable");
      await saveConnection({tokens,shopId:identity.etsyShopId,shopName:identity.name,userId:identity.etsyUserId});
      await pull().catch(() => null);
      after(()=>initializeTree(identity.etsyShopId).catch(()=>console.warn("Drive setup incomplete. Check folders on Dashboard.")));
      await logActivity({action:"settings.etsy_connect",entityType:"settings",label:"Connected Etsy shop"});
      return finish("connected=1"+(destination==="shops"?"&view=manage":""));
    }
    await storeVerifiedShop(session,{...identity,tokens,scopes:ETSY_SCOPES.join(" ")});
    await pull().catch(() => null);
    after(()=>initializeTree(identity.etsyShopId).catch(()=>console.warn("Drive setup incomplete. Check folders on Dashboard.")));
    // Do not log managed shop identity to the unscoped legacy activity table.
    return finish("connected=1&view=manage");
  } catch(err) {
    if(err instanceof WorkspaceShopError||err instanceof ShopAccessError)return fail(err.code);
    return fail("exchange");
  }
}
