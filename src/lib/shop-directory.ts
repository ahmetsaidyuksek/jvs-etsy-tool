import type { ShopGroupView } from "./shop-groups";

export type ShopMenuEntry = { id:string; name:string|null; etsyShopId:string };
export type ShopDirectoryQuery = { term:string; group:string|null; page:number; favorites:string[] };
type Shop = ShopMenuEntry & { source:string; archivedAt:Date|null };
export const pageSize = 60;
const entry = ({id,name,etsyShopId}:ShopMenuEntry) => ({id,name,etsyShopId});

export function menuSeed(registry:Shop[], groups:ShopGroupView[], legacy:boolean, selected:string|null, groupId?:string) {
  const active = registry.filter(s=>!s.archivedAt && (s.source==="managed" || (legacy && s.source==="legacy")));
  const remote = active.length>pageSize || groups.length>pageSize || groups.reduce((n,g)=>n+g.shopIds.length,0)>pageSize*2;
  return {
    remote, shops:(remote ? active.filter(s=>s.id===selected) : active).map(entry),
    groups:remote ? groups.filter(g=>g.id===groupId).map(g=>({...g,shopIds:[]})) : groups,
  };
}

export function directoryPage(shops:ShopMenuEntry[],groups:ShopGroupView[],query:ShopDirectoryQuery){
  const term=query.term.trim().toLowerCase();
  const offset=query.page*pageSize;
  const slice=<T,>(rows:T[])=>rows.slice(offset,offset+pageSize);
  const favorites=new Set(query.favorites);
  const group=query.group===null?null:groups.find(g=>g.id===query.group);
  const members=new Set(group?.shopIds);
  const grouped=new Set(!term && query.group===null ? groups.flatMap(g=>g.shopIds) : []);
  const matches=shops.filter(s=>query.group!==null ? members.has(s.id) : term
    ? (s.name||"").toLowerCase().includes(term)||("#"+s.etsyShopId).includes(term)
    : !grouped.has(s.id));
  const matchingGroups=query.group===null?groups.filter(g=>g.name.toLowerCase().includes(term)):[];
  const pinned=term||query.group!==null?[]:shops.filter(s=>favorites.has(s.id));
  return {shops:slice(matches).map(entry),total:matches.length,
    groups:slice(matchingGroups).map(({id,name})=>({id,name})),hasGroups:groups.length>0,
    pinned:slice(pinned).map(entry),more:Math.max(matches.length,matchingGroups.length,pinned.length)>offset+pageSize};
}
export type ShopPage=ReturnType<typeof directoryPage>;
