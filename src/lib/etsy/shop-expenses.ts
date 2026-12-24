import "server-only";
import { prisma } from "@/lib/db";
import type { AuthSession } from "@/lib/auth/store";
import { authorizeShopSession, listWorkspaceShops, ShopAccessError } from "./shop-registry";
import { currencyScale, validRange, EXPENSE_KEYS, type DashboardRange, type ExpenseValues } from "./dashboard-metrics";

export async function readShopExpenses(session:AuthSession,shopIds:string[],range:DashboardRange){
  const mine=(await listWorkspaceShops(session)).filter(s=>!s.archivedAt&&shopIds.includes(s.id)).map(s=>s.id);
  if(mine.length!==shopIds.length)throw new ShopAccessError("unavailable");
  const rows=await prisma.authWorkspaceShopExpense.findMany({where:{workspaceId:session.workspaceId,shopRecordId:{in:mine},from:range.from,to:range.to}});
  const map=new Map<string,ExpenseValues>();
  for(const r of rows)map.set(r.shopRecordId+"|"+r.currency,{etsyFees:Number(r.etsyFees),production:Number(r.production),shipping:Number(r.shipping),ads:Number(r.ads),other:Number(r.other)});
  return map;
}
export async function saveShopExpenses(session:AuthSession,shopRecordId:string,range:DashboardRange,currency:string,values:ExpenseValues){
  if(!validRange(range.from,range.to)||!currencyScale(currency)||EXPENSE_KEYS.some(k=>!Number.isSafeInteger(values[k])||values[k]<0||values[k]>1_000_000_000_000))throw new Error("Invalid expense data");
  return prisma.$transaction(async tx=>{
    await authorizeShopSession(tx,session);
    const shop=await tx.authWorkspaceShop.findUnique({where:{workspaceId_id:{workspaceId:session.workspaceId,id:shopRecordId}}});
    if(!shop||shop.archivedAt)throw new ShopAccessError("unavailable");
    const key={workspaceId:session.workspaceId,shopRecordId,from:range.from,to:range.to,currency};
    const data={etsyFees:BigInt(values.etsyFees),production:BigInt(values.production),shipping:BigInt(values.shipping),ads:BigInt(values.ads),other:BigInt(values.other)};
    await tx.authWorkspaceShopExpense.upsert({where:{workspaceId_shopRecordId_from_to_currency:key},create:{...key,...data},update:data});
  });
}
