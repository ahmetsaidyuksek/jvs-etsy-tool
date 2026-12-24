"use server";
import { revalidatePath } from "next/cache";
import { requireAccountSession } from "@/lib/auth";
import { assertMutationScope, currentShopState } from "@/lib/etsy/shop-view";
import { activeViewShops } from "@/lib/etsy/scoped-shop";
import { EXPENSE_KEYS, parseExpense, validRange, type ExpenseValues } from "@/lib/etsy/dashboard-metrics";
import { saveShopExpenses } from "@/lib/etsy/shop-expenses";
import { getT } from "@/lib/i18n/server";
export async function saveDashboardExpensesAction(input:{shopId:string;from:string;to:string;currency:string;values:Record<string,unknown>}):Promise<{ok:true}|{ok:false;error:string}>{
  const session=await requireAccountSession(),{t}=await getT();
  try{
    if(!input||typeof input.shopId!=="string"||input.shopId.length>128||typeof input.currency!=="string"||!validRange(input.from,input.to)||!input.values)return {ok:false,error:t("shopDash.invalid")};
    const state=await currentShopState(session);
    await assertMutationScope(session,state.view);
    if(!activeViewShops(state.shops,state.view.selectedId).some(s=>s.id===input.shopId))return {ok:false,error:t("shops.unavailable")};
    const values={} as ExpenseValues;
    for(const k of EXPENSE_KEYS){const v=parseExpense(input.values[k],input.currency);if(v===null)return {ok:false,error:t("shopDash.invalid")};values[k]=v;}
    await saveShopExpenses(session,input.shopId,{from:input.from,to:input.to,preset:"custom"},input.currency,values);
    revalidatePath("/");return {ok:true};
  }catch{return {ok:false,error:t("shopDash.saveError")};}
}
