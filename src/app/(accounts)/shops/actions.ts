"use server";
import { revalidatePath } from "next/cache";
import { assignments } from "@/lib/team/access";
import { platformPrisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { assertMutationScope, currentShopState, ALL_SHOPS, saveShopSelection } from "@/lib/etsy/shop-view";
import { requireAccountSession } from "@/lib/auth";
import { scopedShopPath, workspacePath } from "@/lib/auth/policy";
import { listShopGroups } from "@/lib/shop-groups";
import { archiveWorkspaceShop, listWorkspaceShops } from "@/lib/etsy/shop-registry";
import { deleteConnection } from "@/lib/etsy";
import { getT } from "@/lib/i18n/server";
import { validRange } from "@/lib/etsy/dashboard-metrics";

export async function selectShopAction(id: string, path?: string): Promise<{error:string}|never> {
  const session=await requireAccountSession(),{t}=await getT();
  if(typeof id!=="string" || id.length>(id.startsWith("shared:")?167:128))return {error:t("shops.unavailable")};
  const {view}=await currentShopState(session);
  await assertMutationScope(session,view);
  if(id.startsWith("shared:")){
    const target=id.slice(7);
    const [grant]=target?await assignments(platformPrisma,session,target):[];
    if(!grant)return {error:t("shops.unavailable")};
    await saveShopSelection(session,id,grant.workspaceId);
    revalidatePath("/","layout");
    if(typeof path==="string" && path.startsWith("/managed?") && path.length<500){
      const params=new URLSearchParams(path.slice(9));
      const from=params.get("from"),to=params.get("to");
      if(validRange(from,to))redirect("/?from="+from+"&to="+to);
    }
    redirect("/");
  }
  const shops=await listWorkspaceShops(session);
  const group=id.startsWith("group:") && (await listShopGroups(session.workspaceId)).some(g=>g.id===id.slice(6));
  const shop=shops.find(s=>s.id===id && !s.archivedAt);
  if(!group && id!==ALL_SHOPS && (!shop || (shop.source==="legacy"&&!session.legacyAccess)))return {error:t("shops.unavailable")};
  await saveShopSelection(session,id);
  revalidatePath("/","layout");
  let destination="/";
  if(!view.shared && !view.lostShared && !group && typeof path==="string"&&path.length<=1000&&path.startsWith("/")&&!path.startsWith("//")&&!path.includes("\\")){
    const url=new URL(path,"https://local.invalid");
    if(url.origin==="https://local.invalid" && url.pathname==="/new-product" && shop) destination="/new-product";
    else if(url.origin==="https://local.invalid" && !url.pathname.startsWith("/api/") && (scopedShopPath(url.pathname)||workspacePath(url.pathname)||url.pathname==="/account")){
      const kept=new URLSearchParams();
      for(const key of ["p","from","to","state","days"]){const value=url.searchParams.get(key);if(value&&value.length<=20)kept.set(key,value);}
      destination=url.pathname+(kept.size?"?"+kept.toString():"");
    }
  }
  redirect(destination);
}

export async function archiveShopAction(shopRecordId:string):Promise<{ok:true}|{ok:false;error:string}> {
  const session=await requireAccountSession(),{t}=await getT();
  if(typeof shopRecordId!=="string"||shopRecordId.length>128)return {ok:false,error:t("shops.unavailable")};
  try {
    const {shops,view}=await currentShopState(session);
    await assertMutationScope(session,view);
    const shop=shops.find(s=>s.id===shopRecordId);
    if(!shop)return {ok:false,error:t("shops.unavailable")};
    if(shop.source==="legacy") {
      if(!session.legacyAccess)return {ok:false,error:t("shops.unavailable")};
      await deleteConnection(shop.etsyShopId);
    } else {
      await archiveWorkspaceShop(session,shop.id);
    }
    revalidatePath("/shops"); revalidatePath("/settings"); revalidatePath("/workspace");
    return {ok:true};
  } catch { return {ok:false,error:t("shops.archiveFailed")}; }
}
