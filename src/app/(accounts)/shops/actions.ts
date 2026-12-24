"use server";
import { revalidatePath } from "next/cache";
import { requireAccountSession } from "@/lib/auth";
import { listWorkspaceShops, archiveWorkspaceShop } from "@/lib/etsy/shop-registry";
import { deleteConnection } from "@/lib/etsy";
import { getT } from "@/lib/i18n/server";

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
