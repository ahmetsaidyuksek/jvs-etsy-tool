import "server-only";
import { fetchShopInfo, LIST_STATES, type ShopReadApi, type ShopRecord } from "./scoped-shop";
import type { EtsyMoney, EtsyReceiptFull, EtsyListingState } from "./types";
const DAY=86400000;
export type DashboardRange={from:string;to:string;preset:string};
const iso=(d:Date)=>d.toISOString().slice(0,10);
function date(s:unknown):Date|null {
  if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;
  const d=new Date(s+"T00:00:00.000Z");return Number.isFinite(+d)&&iso(d)===s?d:null;
}
export function validRange(from:unknown,to:unknown,now=new Date()){
  const a=date(from),b=date(to),today=date(iso(now))!;
  return !!a&&!!b&&a<=b&&b<=today&&(+b-+a)/DAY<=365;
}
export function dashboardRange(params:Record<string,unknown>,now=new Date()):DashboardRange{
  const today=date(iso(now))!;
  if(validRange(params.from,params.to,now))return {from:String(params.from),to:String(params.to),preset:"custom"};
  const p=typeof params.p==="string"?params.p:"30";
  if(p==="month")return {from:iso(new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),1))),to:iso(today),preset:p};
  if(p==="lastMonth")return {from:iso(new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()-1,1))),to:iso(new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),0))),preset:p};
  const days=p==="7"?7:p==="90"?90:30;
  return {from:iso(new Date(+today-(days-1)*DAY)),to:iso(today),preset:String(days)};
}
export function rangeSeconds(range:DashboardRange,now=new Date()){
  return {min:Math.floor(+date(range.from)!/1000),max:Math.min(Math.floor((+date(range.to)!+DAY-1000)/1000),Math.floor(+now/1000))};
}
const scales = new Map<string, number>();
export function currencyScale(currency: string): number | null {
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  const existing = scales.get(currency);
  if (existing !== undefined) return existing;
  try {
    const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    const scale = 10 ** digits;
    if (scales.size < 256) scales.set(currency, scale);
    return scale;
  } catch {
    return null;
  }
}
export function minor(m:EtsyMoney|null|undefined,currency:string):number|null{
  const scale=currencyScale(currency);
  if(!m||m.currency_code!==currency||!scale||!Number.isSafeInteger(m.amount)||!Number.isSafeInteger(m.divisor)||m.divisor<=0)return null;
  const value=Math.round(m.amount/m.divisor*scale);return Number.isSafeInteger(value)?value:null;
}
export function formatMinor(value:number|null,currency:string,locale:string){
  const scale=currencyScale(currency);
  return value!==null&&scale?new Intl.NumberFormat(locale,{style:"currency",currency}).format(value/scale):"—";
}
export type CurrencySales={currency:string;revenue:number;orders:number;units:number;days:Record<string,{revenue:number;orders:number}>};
export type ReceiptTotals={complete:boolean;orders:number;units:number;moneyComplete:boolean;currencies:CurrencySales[];records:number};
export type ListingCounts=Record<EtsyListingState,number|null>;

function paidOrder(r:EtsyReceiptFull){return r.is_paid===true&&!/cancel|fully refunded/i.test(r.status??"");}
export function summarizeReceipts(receipts:EtsyReceiptFull[],shop:ShopRecord,currency:string|null,complete:boolean,range:DashboardRange):ReceiptTotals{
  const groups=new Map<string,CurrencySales>(); let orders=0,units=0,moneyComplete=complete;
  const seen=new Set<number>();
  const ensure=(code:string)=>{let g=groups.get(code);if(!g){g={currency:code,revenue:0,orders:0,units:0,days:{}};groups.set(code,g);}return g;};
  if(currency&&currencyScale(currency))ensure(currency);
  for(const r of receipts){
    const actual=(r as EtsyReceiptFull & {shop_id?:number}).shop_id;
    if(actual!=null&&String(actual)!==shop.etsyShopId)throw new Error("Wrong shop receipt");
    if(!Number.isSafeInteger(r.receipt_id)||r.receipt_id<=0||seen.has(r.receipt_id)){complete=false;moneyComplete=false;continue;}
    seen.add(r.receipt_id);
    if(!paidOrder(r))continue;
    const stamp=r.created_timestamp??r.create_timestamp;
    if(!stamp||!Number.isFinite(stamp)){complete=false;moneyComplete=false;continue;}
    const day=iso(new Date(stamp*1000));
    if(day<range.from||day>range.to){complete=false;moneyComplete=false;continue;}
    orders++;
    const qty=(r.transactions??[]).reduce((n,x)=>n+(Number.isSafeInteger(x.quantity)&&x.quantity!>0?x.quantity!:0),0);units+=qty;
    // Etsy subtotal already excludes discounts and taxes; add the buyer's shipping
    // and subtract refunds once. Do not subtract sales tax twice.
    const code=r.subtotal?.currency_code;
    if(!code||!currencyScale(code)){moneyComplete=false;continue;}
    const sub=minor(r.subtotal,code),shipping=minor(r.total_shipping_cost,code),refunds=(r.refunds??[]).map(x=>minor(x.amount,code));
    if(sub===null||shipping===null||refunds.some(x=>x===null)){moneyComplete=false;continue;}
    const revenue=sub+shipping-refunds.reduce<number>((n,x)=>n+(x??0),0);
    if(!Number.isSafeInteger(revenue)){moneyComplete=false;continue;}
    const group=ensure(code);group.revenue+=revenue;group.orders++;group.units+=qty;
    const daily=group.days[day]??{revenue:0,orders:0};daily.revenue+=revenue;daily.orders++;group.days[day]=daily;
  }
  return {complete,orders,units,moneyComplete,records:seen.size,currencies:[...groups.values()].sort((a,b)=>a.currency.localeCompare(b.currency))};
}
export async function scanShopReceipts(api:ShopReadApi,shop:ShopRecord,currency:string|null,range:DashboardRange){
  const bounds=rangeSeconds(range),receipts:EtsyReceiptFull[]=[];let complete=false,expected:number|null=null;
  // Bound loading per shop. If a range is too large, partial figures are clearly
  // marked and cannot be treated as complete profit or revenue.
  for(let p=0;p<15;p++){
    const page=await api.getReceiptsPage(bounds.min,bounds.max,p*100,100);
    if(!Number.isSafeInteger(page.count)||page.count<0)break;
    if(expected===null)expected=page.count;
    if(page.count!==expected)break;
    receipts.push(...page.results);
    if(receipts.length===expected){complete=true;break;}
    if(page.results.length<100||receipts.length>expected)break;
  }
  return summarizeReceipts(receipts,shop,currency,complete,range);
}
export type ShopInfo = Awaited<ReturnType<typeof fetchShopInfo>>;
export async function fetchListingCounts(api: ShopReadApi, info: ShopInfo) {
  const states = await Promise.all(LIST_STATES.map(async state => {
    if (state === "active" && info.active !== null) return [state, info.active] as const;
    try {
      // Etsy returns the whole state count even for a one-row page.
      const page = await api.getShopListings({ state, limit: 1, offset: 0, includeImages: false });
      return [state, Number.isSafeInteger(page.count) && page.count >= 0 ? page.count : null] as const;
    } catch {
      return [state, null] as const;
    }
  }));
  const listingCounts = Object.fromEntries(states) as ListingCounts;
  const values = Object.values(listingCounts);
  const totalListings = values.every(n => n !== null) ? values.reduce<number>((n, x) => n + (x ?? 0), 0) : null;
  return { listingCounts, totalListings };
}

export type DashboardMetrics = Awaited<ReturnType<typeof fetchListingCounts>> & {
  info: ShopInfo;
  receipts: ReceiptTotals | null;
};

export type ExpenseValues={etsyFees:number;production:number;shipping:number;ads:number;other:number};
export const EXPENSE_KEYS=["etsyFees","production","shipping","ads","other"] as const;
export const expenseTotal=(x:ExpenseValues)=>EXPENSE_KEYS.reduce((n,k)=>n+x[k],0);
export function parseExpense(value:unknown,currency:string):number|null{
  const scale=currencyScale(currency);
  if(typeof value!=="string"||!scale||!/^\d{1,10}(?:[.,]\d{1,4})?$/.test(value.trim()))return null;
  const amount=Number(value.trim().replace(",",".")),v=Math.round(amount*scale);
  return Number.isSafeInteger(v)&&v>=0&&Math.abs(amount*scale-v)<1e-5?v:null;
}
export type FinanceRow={shopId:string;name:string;currency:string;sales:CurrencySales;complete:boolean;expenses:ExpenseValues|null;profit:number|null};
export function financialRows(items:{shop:ShopRecord;data:DashboardMetrics|null}[],expenses:Map<string,ExpenseValues>):FinanceRow[]{
  return items.flatMap(({shop,data})=>(data?.receipts?.currencies??[]).map(s=>{
    const cost=expenses.get(shop.id+"|"+s.currency)??null;
    const complete=!!data?.receipts?.complete&&!!data?.receipts?.moneyComplete;
    return {shopId:shop.id,name:shop.name??"#"+shop.etsyShopId,currency:s.currency,sales:s,complete,expenses:cost,profit:complete&&cost?s.revenue-expenseTotal(cost):null};
  }));
}
export function aggregateFinance(rows:FinanceRow[],allCovered:boolean){
  return [...new Set(rows.map(r=>r.currency))].map(currency=>{
    const members=rows.filter(r=>r.currency===currency),complete=allCovered&&members.every(r=>r.complete);
    const days:Record<string,{revenue:number;orders:number}>={};
    for(const r of members)for(const [d,v] of Object.entries(r.sales.days)){const cur=days[d]??{revenue:0,orders:0};cur.revenue+=v.revenue;cur.orders+=v.orders;days[d]=cur;}
    return {currency,revenue:complete?members.reduce((n,r)=>n+r.sales.revenue,0):null,
      expenses:complete&&members.every(r=>r.expenses!==null)?members.reduce((n,r)=>n+expenseTotal(r.expenses!),0):null,
      profit:complete&&members.every(r=>r.profit!==null)?members.reduce((n,r)=>n+r.profit!,0):null,days,complete,members};
  });
}
