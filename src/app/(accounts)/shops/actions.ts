"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ALL_SHOPS, encodeShopView, SHOP_VIEW_COOKIE } from "@/lib/etsy/shop-view";
import { requireAccountSession } from "@/lib/auth";
import { scopedShopPath } from "@/lib/auth/policy";
import { listWorkspaceShops, archiveWorkspaceShop } from "@/lib/etsy/shop-registry";
import { deleteConnection } from "@/lib/etsy";
import { getT } from "@/lib/i18n/server";

export async function selectShopAction(id: string, path?: string): Promise<{error:string}|never> {
  const session=await requireAccountSession(),{t}=await getT();
  if(typeof id!=="string" || id.length>128)return {error:t("shops.unavailable")};
  const shops=await listWorkspaceShops(session);
  const shop=shops.find(s=>s.id===id && !s.archivedAt);
  if(id!==ALL_SHOPS && !shop)return {error:t("shops.unavailable")};
  (await cookies()).set(SHOP_VIEW_COOKIE,await encodeShopView(session,id),{httpOnly:true,sameSite:"lax",secure:process.env.NODE_ENV==="production",path:"/"});
  redirect(typeof path==="string"&&(scopedShopPath(path)||path==="/account")?path:"/");
}

export async function archiveShopAction(shopRecordId:string):Promise<{ok:true}|{ok:false;error:string}> {
  const session=await requireAccountSession(),{t}=await getT();
  if(typeof shopRecordId!=="string"||shopRecordId.length>128)return {ok:false,error:t("shops.unavailable")};
  try {
    const shop=(await listWorkspaceShops(session)).find(s=>s.id===shopRecordId);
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
