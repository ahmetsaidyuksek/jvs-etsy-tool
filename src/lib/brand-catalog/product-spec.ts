// Flexible catalog product data. The existing apparel format stays intact when spec is null.
import { z } from "zod";
import { MAX_PRODUCTS, MAX_PRODUCTS_THREE_VARIATIONS, VARIATION_OPTIONS_MAX, VARIATION_VALUE_MAX } from "@/lib/etsy/limits";

const norm = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
const variationText = z.string().trim().min(1).max(VARIATION_VALUE_MAX).refine(v=>!/[()]/.test(v));
const cost = z.number().finite().min(0).max(100000).nullable();
export const flexibleAxisSchema = z.object({name:variationText, values:z.array(variationText).min(1).max(VARIATION_OPTIONS_MAX)});
export type FlexibleAxis = z.infer<typeof flexibleAxisSchema>;
export type FlexibleCombination = {keys:string[]; cost:number|null; enabled:boolean};
export const flexibleCap = (n:number)=>n===3 ? MAX_PRODUCTS_THREE_VARIATIONS : MAX_PRODUCTS;
export const combinationCount=(axes:readonly FlexibleAxis[])=>axes.reduce((n,a)=>n*a.values.length,1);
export const combinationKey=(keys:readonly string[])=>JSON.stringify(keys);
// Never expand an invalid/unbounded Cartesian product.
export function flexibleCombinations(axes:readonly FlexibleAxis[]):string[][] {
  if(axes.length>3 || axes.some(a=>!a.values.length || a.values.length>VARIATION_OPTIONS_MAX) || combinationCount(axes)>flexibleCap(axes.length)) return [];
  return axes.reduce<string[][]>((rows,a)=>rows.flatMap(row=>a.values.map(v=>[...row,v])),[[]]);
}
export const flexibleSpecSchema=z.object({
  version:z.literal(1),
  attributes:z.array(z.object({name:z.string().trim().min(1).max(80),value:z.string().trim().min(1).max(250)})).max(40),
  axes:z.array(flexibleAxisSchema).max(3),
  baseCost:cost,
  combinations:z.array(z.object({keys:z.array(variationText).min(1).max(3),cost,enabled:z.boolean()})).max(MAX_PRODUCTS_THREE_VARIATIONS),
}).superRefine((v,ctx)=>{
  const unique=(values:string[])=>new Set(values.map(norm)).size===values.length;
  if(!unique(v.attributes.map(a=>a.name)) || !unique(v.axes.map(a=>a.name)) || v.axes.some(a=>!unique(a.values))) ctx.addIssue({code:"custom",message:"Duplicate attribute, axis or value"});
  if(combinationCount(v.axes)>flexibleCap(v.axes.length)) ctx.addIssue({code:"custom",message:"Too many combinations"});
  const combos=new Set(flexibleCombinations(v.axes).map(combinationKey));
  const keys=v.combinations.map(c=>combinationKey(c.keys));
  if(keys.some(k=>!combos.has(k)) || new Set(keys).size!==keys.length) ctx.addIssue({code:"custom",message:"Invalid or duplicate combination"});
});
export type FlexibleSpec=z.infer<typeof flexibleSpecSchema>;
export const emptyFlexibleSpec=():FlexibleSpec=>({version:1,attributes:[],axes:[],baseCost:null,combinations:[]});
export function parseFlexibleSpec(raw:string|null|undefined):FlexibleSpec|null {
  if(!raw) return null;
  try { const result=flexibleSpecSchema.safeParse(JSON.parse(raw));return result.success?result.data:null; } catch{return null;}
}
export function pruneCombinations(axes:readonly FlexibleAxis[], rows:readonly FlexibleCombination[]) {
  const keys=new Set(flexibleCombinations(axes).map(combinationKey));
  return rows.filter(c=>keys.has(combinationKey(c.keys)));
}
export function cleanedSupplierNames(names:readonly string[]) {
  const unique=new Map<string,string>();
  for(const raw of names){const name=raw.normalize("NFKC").trim().replace(/\s+/g," ");if(name && !unique.has(norm(name))) unique.set(norm(name),name);}
  return [...unique].map(([normalizedName,name])=>({normalizedName,name}));
}
export function isApparelCategory(category:string) {
  return /\b(clothing|apparel|giyim|kiyafet|bekleidung)\b/i.test(category.normalize("NFKD").replace(/\p{M}/gu,"").replace(/\u0131/g,"i"));
}
export const ATTRIBUTE_PRESETS=["material","dimensions","weight","capacity","finish","chainLength","wax","scent","burnTime","backing","thickness","compatibility","printArea","fit"] as const;
export type AttributePreset=typeof ATTRIBUTE_PRESETS[number];
export function suggestedAttributes(category:string,subcategory:string,kind:string):AttributePreset[] {
  const text=[category,subcategory,kind].join(" ").toLowerCase();
  if(/jewelry|jewellery|necklace|bracelet|ring|tak[iı]|schmuck/.test(text)) return ["material","finish","chainLength","dimensions"];
  if(/mug|cup|tumbler|drinkware|kupa|bottle|becher/.test(text)) return ["material","capacity","dimensions","printArea"];
  if(/candle|mum|kerze/.test(text)) return ["wax","scent","weight","burnTime","dimensions"];
  if(/mat|rug|carpet|paspa|teppich/.test(text)) return ["material","dimensions","thickness","backing"];
  if(/phone|case|tablet|device|telefon/.test(text)) return ["material","compatibility","dimensions","printArea"];
  if(isApparelCategory(category)) return ["material","fit","weight","printArea"];
  return ["material","dimensions","weight","printArea"];
}
