import "server-only";
import { prisma } from "@/lib/db";
import type { AuthSession } from "@/lib/auth/store";
import { RealEtsyApi, type EtsyApi } from "./client";
import { makeDbTokenStore } from "./index";
import { boundShopId, CONNECTION_ID, isShopId } from "./workspace-shop";
import { listWorkspaceShops, makeManagedShopTokenStore, ShopAccessError } from "./shop-registry";
import { ALL_SHOPS } from "./shop-view";
import type { EtsyListingState, EtsyMoney, EtsyReceiptFull, EtsyShopListing } from "./types";

export type ShopRecord = Awaited<ReturnType<typeof listWorkspaceShops>>[number];
export type ShopReadApi = Pick<EtsyApi,"getShop"|"getShopListings"|"getReceiptsPage"|"getShippingProfiles"|"getReturnPolicies"|"getReadinessStateDefinitions"|"getProductionPartners"|"getShopSections">;
function readOnly(api:EtsyApi):ShopReadApi {
  return {getShop:()=>api.getShop(),getShopListings:q=>api.getShopListings(q),getReceiptsPage:(a,b,c,d)=>api.getReceiptsPage(a,b,c,d),getShopSections:()=>api.getShopSections(),getShippingProfiles:()=>api.getShippingProfiles(),getReturnPolicies:()=>api.getReturnPolicies(),getReadinessStateDefinitions:()=>api.getReadinessStateDefinitions(),getProductionPartners:()=>api.getProductionPartners()};
}
export const LIST_STATES = ["active","draft","inactive","expired","sold_out"] as const;

// Dashboard totals always use the owner's registry, even with a group selected.
export async function ownerDashboardShops(session: AuthSession) {
  const shops = await listWorkspaceShops(session);
  return shops.filter(shop => !shop.archivedAt &&
    (shop.source === "managed" || (shop.source === "legacy" && session.legacyAccess)));
}

export function activeViewShops(shops: ShopRecord[], selectedId: string | null) {
  const active=shops.filter(s=>!s.archivedAt);
  return selectedId===ALL_SHOPS?active:active.filter(s=>s.id===selectedId);
}

/** Only session-owned, currently authorized shop credentials; no default fallback. */
export async function getShopApi(session: AuthSession, recordId: string): Promise<EtsyApi> {
  const shop=(await listWorkspaceShops(session)).find(s=>s.id===recordId&&!s.archivedAt);
  if(!shop || !isShopId(shop.etsyShopId))throw new ShopAccessError("unavailable");
  if(shop.source==="managed")return new RealEtsyApi(makeManagedShopTokenStore(session,shop.id),shop.etsyShopId);
  if(shop.source!=="legacy"||!session.legacyAccess)throw new ShopAccessError("forbidden");
  const conn=await prisma.etsyConnection.findUnique({where:{id:CONNECTION_ID},select:{shopId:true,userId:true}});
  if(conn?.shopId!==shop.etsyShopId||await boundShopId()!==shop.etsyShopId)throw new ShopAccessError("connectionChanged");
  const tokens=makeDbTokenStore(shop.etsyShopId,conn.userId);
  const stillActive=async()=>{
    if(!(await listWorkspaceShops(session, true)).some(s=>s.id===shop.id&&s.source==="legacy"&&!s.archivedAt&&s.etsyShopId===shop.etsyShopId))throw new ShopAccessError("unavailable");
  };
  return new RealEtsyApi({load:async()=>{await stillActive();return tokens.load();},save:async t=>{await stillActive();return tokens.save(t);}},shop.etsyShopId);
}

export async function getShopReadApi(session: AuthSession, recordId: string): Promise<ShopReadApi> {
  return readOnly(await getShopApi(session,recordId));
}

export type Money={amount:number;currency:string};
export function money(m:EtsyMoney|null|undefined):Money|null {
  if(!m||!Number.isSafeInteger(m.amount)||!Number.isSafeInteger(m.divisor)||m.divisor<=0||!/^[A-Z]{3}$/.test(m.currency_code))return null;
  return {amount:m.amount/m.divisor,currency:m.currency_code};
}
export const moneyText=(m:Money|null,locale:string)=>m?new Intl.NumberFormat(locale,{style:"currency",currency:m.currency}).format(m.amount):"—";
const tid=(n:number)=>{if(!Number.isSafeInteger(n)||n<=0)throw new Error("Invalid Etsy ID");return String(n);};
const title=(s:string|null|undefined)=>String(s??"").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").slice(0,240);
export function listingSummary(s:EtsyShopListing,shop:ShopRecord){
  if(tid(s.shop_id)!==shop.etsyShopId)throw new ShopAccessError("connectionChanged");
  return {id:tid(s.listing_id),title:title(s.title),state:s.state,price:money(s.price),quantity:Number.isFinite(s.quantity)?Math.max(0,s.quantity):null};
}
export function receiptSummary(r:EtsyReceiptFull,shop:ShopRecord) {
  const maybeShop=(r as EtsyReceiptFull & {shop_id?:number}).shop_id;
  if(maybeShop!=null&&tid(maybeShop)!==shop.etsyShopId)throw new ShopAccessError("connectionChanged");
  const timestamp=r.created_timestamp??r.create_timestamp;
  const total=money(r.grandtotal);
  const refunds=(r.refunds??[]).map(v=>money(v.amount));
  const refunded=refunds.every(v=>v&&total&&v.currency===total.currency)
    ? total?{amount:refunds.reduce((a,v)=>a+v!.amount,0),currency:total.currency}:null:null;
  // Only project business totals and product titles; never retain buyer, address, email or raw receipt.
  return {id:tid(r.receipt_id),createdAt:timestamp&&Number.isFinite(timestamp)?new Date(timestamp*1000).toISOString():null,status:title(r.status),paid:r.is_paid===true,total,refunds:refunded,
    items:(r.transactions??[]).map(t=>({title:title(t.title),quantity:Math.max(1,Math.trunc(t.quantity??1))}))};
}

export function pageOf(value:unknown){return typeof value==="string"&&/^\d{1,4}$/.test(value)?Math.min(1000,Math.max(1,Number(value))):1;}
export function stateOf(value:unknown):EtsyListingState{return typeof value==="string"&&(LIST_STATES as readonly string[]).includes(value)?value as EtsyListingState:"active";}
export function daysOf(value:unknown):number{return value==="7"?7:value==="90"?90:30;}
export function rangeOfDays(days:number,now=new Date()){
  const end=Math.floor(now.getTime()/1000);
  return {minCreated:Math.max(0,end-days*86400),maxCreated:end};
}
export const PAGE_SIZE=25;
const countOf=(n:number)=>Number.isSafeInteger(n)&&n>=0?n:null;
export async function fetchListings(api:ShopReadApi,shop:ShopRecord,state:EtsyListingState,page:number){
  const r=await api.getShopListings({state,offset:(page-1)*PAGE_SIZE,limit:PAGE_SIZE});
  return {count:countOf(r.count),rows:r.results.map(s=>listingSummary(s,shop))};
}
export async function fetchReceipts(api:ShopReadApi,shop:ShopRecord,days:number,page:number){
  const range=rangeOfDays(days),r=await api.getReceiptsPage(range.minCreated,range.maxCreated,(page-1)*PAGE_SIZE,PAGE_SIZE);
  return {count:countOf(r.count),rows:r.results.map(s=>receiptSummary(s,shop))};
}
export async function fetchShopInfo(api:ShopReadApi,shop:ShopRecord){
  const s=await api.getShop();
  if(tid(s.shop_id)!==shop.etsyShopId)throw new ShopAccessError("connectionChanged");
  return {id:shop.id,name:s.shop_name,currency:typeof s.currency_code==="string"&&/^[A-Z]{3}$/.test(s.currency_code)?s.currency_code:null,
    active:countOf(s.listing_active_count??-1),sold:countOf(s.transaction_sold_count??-1),favorites:countOf(s.num_favorers??-1)};
}
export type SettingList={id:string;label:string}[];
export async function fetchShopSettings(api:ShopReadApi,shop:ShopRecord){
  const info=await fetchShopInfo(api,shop);
  const parts=await Promise.allSettled([
    api.getShopSections().then(r=>r.map(v=>({id:tid(v.shop_section_id),label:title(v.title)}))),
    api.getShippingProfiles().then(r=>r.map(v=>({id:tid(v.shipping_profile_id),label:title(v.title)}))),
    api.getReturnPolicies().then(r=>r.map(v=>({id:tid(v.return_policy_id),label:"#"+v.return_policy_id}))),
    api.getReadinessStateDefinitions().then(r=>r.map(v=>({id:tid(v.readiness_state_id),label:title(v.processing_days_display_label??v.readiness_state)}))),
    api.getProductionPartners().then(r=>r.map(v=>({id:tid(v.production_partner_id),label:title(v.partner_name)}))),
  ]);
  return {info,parts:parts.map(v=>v.status==="fulfilled"?v.value:null)};
}
export type ShopResult<T>={shop:ShopRecord;data:T|null};
export async function mapShopView<T>(session:AuthSession,shops:ShopRecord[],load:(api:ShopReadApi,shop:ShopRecord)=>Promise<T>,connect:(session:AuthSession,id:string)=>Promise<ShopReadApi>=getShopReadApi):Promise<ShopResult<T>[]> {
  const out:ShopResult<T>[]=[];
  for(let start=0;start<shops.length;start+=3){
    const group=await Promise.all(shops.slice(start,start+3).map(async shop=>{
      try{return {shop,data:await load(await connect(session,shop.id),shop)};}
      catch{return {shop,data:null};}
    }));
    out.push(...group);
  }
  return out;
}
