import type { ShopGroupView } from "./shop-groups";

export type ShopMenuEntry = { id:string; name:string|null; etsyShopId:string };
export type ShopDirectoryQuery = { term:string; group:string|null; page:number; favorites:string[] };
export type SharedShop = {id:string; name:string; role:string|null; workspace:string};
type Assignment = {shopRecordId:string; name:string; roleName:string|null; workspace:string};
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

// The same comparison must work in the browser and the server runtime,
// including searches for dotted and dotless I in Turkish shop names.
export function searchKey(text:string) {
  return text.normalize("NFC").toLowerCase().replaceAll("i\u0307","i").replaceAll("ı","i");
}

export function directoryPage(shops:ShopMenuEntry[],groups:ShopGroupView[],query:ShopDirectoryQuery){
  const term=searchKey(query.term.trim());
  const offset=query.page*pageSize;
  const slice=<T,>(rows:T[])=>rows.slice(offset,offset+pageSize);
  const favorites=new Set(query.favorites);
  const group=query.group===null?null:groups.find(g=>g.id===query.group);
  const members=new Set(group?.shopIds);
  const grouped=new Set(!term && query.group===null ? groups.flatMap(g=>g.shopIds) : []);
  const tagged=new Set(term && query.group===null?groups.filter(g=>searchKey(g.name).includes(term)).flatMap(g=>g.shopIds):[]);
  const matches=shops.filter(s=>query.group!==null ? members.has(s.id) : term
    ? tagged.has(s.id)||searchKey(s.name||"").includes(term)||("#"+s.etsyShopId).includes(term)
    : !grouped.has(s.id));
  const matchingGroups=query.group===null?groups.filter(g=>searchKey(g.name).includes(term)):[];
  const pinned=term||query.group!==null?[]:shops.filter(s=>favorites.has(s.id));
  return {shops:slice(matches).map(entry),total:matches.length,
    groups:slice(matchingGroups).map(({id,name})=>({id,name})),hasGroups:groups.length>0,
    pinned:slice(pinned).map(entry),more:Math.max(matches.length,matchingGroups.length,pinned.length)>offset+pageSize};
}
export type ShopPage=ReturnType<typeof directoryPage>;

/** assignedShops supplies a stable workspace/record ordering. Keep only this
 * page's public fields, never touch the owner's registry, groups or favorites. */
export function sharedDirectoryPage(assignments:readonly Assignment[], query:Pick<ShopDirectoryQuery,"term"|"page">) {
  const term=searchKey(query.term.trim());
  const start=query.page*pageSize;
  const shops:SharedShop[]=[];
  let total=0;
  for(const {shopRecordId,name,roleName,workspace} of assignments) {
    if(term && !searchKey(name).includes(term) && !searchKey(workspace).includes(term) &&
      !searchKey(roleName??"").includes(term)) continue;
    if(total>=start && shops.length<pageSize)shops.push({id:shopRecordId,name,role:roleName,workspace});
    total++;
  }
  return {shops,total,more:total>start+pageSize};
}
export type SharedShopPage=ReturnType<typeof sharedDirectoryPage>;
