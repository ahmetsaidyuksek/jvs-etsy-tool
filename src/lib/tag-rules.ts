import { z } from "zod";

export const policyPrefix="policy:";
export const fileKinds=["SkuDesign","SkuFile"] as const;
export const catalogKinds=["CatalogModel","MockupColor","CatalogSupplier"] as const;
export const modes=["keep","private","any","every","all"] as const;
const ids=z.array(z.string().min(1).max(160)).max(64).refine(v=>new Set(v).size===v.length);
export const ruleSchema=z.strictObject({mode:z.enum(modes),labels:ids,tags:ids}).refine(r=>
  (r.mode==="every" || r.mode==="any") === (r.tags.length>0));
export type Rule=z.infer<typeof ruleSchema>;
export type Tag={id:string;name:string;shopIds:string[]};
export type GrantRow={kind:string;resourceId:string;target:string};
export const emptyRule:Rule={mode:"keep",labels:[],tags:[]};
export function parseRule(target:string):Rule|null{
  if(!target.startsWith(policyPrefix))return null;
  try{return ruleSchema.parse(JSON.parse(target.slice(policyPrefix.length)));}
  catch{return null;}
}
export function encodeRule(rule:Rule){return policyPrefix+JSON.stringify(ruleSchema.parse(rule));}
export function matches(rule:Rule,shopTags:Set<string>){
  switch(rule.mode){
    case "all":return true;
    case "every":return rule.tags.length>0 && rule.tags.every(t=>shopTags.has(t));
    case "any":return rule.tags.some(t=>shopTags.has(t));
    default:return false;
  }
}
export function tagIndex(tags:Pick<Tag,"id"|"shopIds">[]){
  const byShop=new Map<string,Set<string>>();
  for(const tag of tags)for(const shop of tag.shopIds){
    const set=byShop.get(shop)??new Set<string>();
    set.add(tag.id);
    byShop.set(shop,set);
  }
  return byShop;
}
export function references(row:GrantRow,id:string){
  const rule=parseRule(row.target);
  return row.target==="group:"+id || !!rule && (rule.tags.includes(id)||rule.labels.includes(id));
}
export function audienceFor(target:string,byShop:Map<string,Set<string>>,shops:string[]){
  if(target.startsWith("shop:"))return [target.slice(5)];
  if(target.startsWith("group:"))return shops.filter(id=>byShop.get(id)?.has(target.slice(6)));
  const rule=parseRule(target);
  return rule?shops.filter(id=>matches(rule,byShop.get(id)??new Set())):[];
}
