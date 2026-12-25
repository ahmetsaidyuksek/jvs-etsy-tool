import {z} from "zod";

export const fields = ["shop_name","file_type","section","product_type","category"] as const;
export type Field = typeof fields[number];
export type Values = Partial<Record<Field,string|null>>;
export const templateSchema = z.array(z.strictObject({
  field:z.enum(fields), join:z.boolean(),
})).min(1).max(fields.length).refine(items=>
  !items[0]?.join && items.some(item=>item.field==="shop_name") &&
  new Set(items.map(item=>item.field)).size===items.length);
export type Template = z.infer<typeof templateSchema>;
export const standard:Template = ["shop_name","file_type","section"].map(field=>({field:field as Field,join:false}));

export function move(items:Template,field:Field,index:number):Template {
  const order=items.map(item=>item.field).filter(f=>f!==field);
  order.splice(index,0,field);
  return order.map((field,i)=>({field,join:items[i]?.join??false}));
}

export function renderPath(template:Template,values:Values) {
  const groups:{name:string;fields:Field[]}[]=[];
  const missing:Field[]=[];
  let group:typeof groups[number]|undefined;
  for(const {field,join} of template){
    if(!join)group=undefined;
    const value=values[field]?.trim().normalize("NFC");
    if(!value){missing.push(field);continue;}
    if(!group){
      group={name:value,fields:[field]};
      groups.push(group);
    }else{
      group.name+=" - "+value;
      group.fields.push(field);
    }
  }
  const invalid=missing.includes("shop_name")||groups.some(({name})=>
    name.length>255 || /[\\/\x00-\x1f]/.test(name) || /^\.{1,2}$/.test(name));
  return {groups,missing,invalid};
}
