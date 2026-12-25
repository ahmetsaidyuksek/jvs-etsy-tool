import "server-only";
import {requireAccountSession} from "@/lib/auth";
import {currentShopState,assertMutationScope} from "@/lib/etsy/shop-view";
import type {ShopView} from "@/lib/etsy/shop-view";

export function requireSelectedGrant(view:ShopView,id:string){
  if(!id || view.shared?.shopRecordId!==id || view.selectedId!==id)throw Error("Shop selection changed");
  return view.shared;
}

export async function requireSharedSession(id:string){
  const session=await requireAccountSession();
  const {view}=await currentShopState(session);
  await assertMutationScope(session,view);
  requireSelectedGrant(view,id);
  return session;
}
