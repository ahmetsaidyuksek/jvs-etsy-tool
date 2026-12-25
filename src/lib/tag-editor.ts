import "server-only";
import { createHash } from "node:crypto";
import {z} from "zod";
import type {Prisma} from "@/generated/prisma/client";
import type {AuthSession} from "./auth/store";
import {platformPrisma as db} from "./db";
import {authorizeShopSession} from "./etsy/shop-registry";
import {idsOf} from "./shop-groups";
import {libraryRows,hasDraftDependency} from "./resource-library";
import {assertSeparateRule} from "./tag-hierarchy";
import {audienceFor,emptyRule,encodeRule,modes,parseRule,policyPrefix,tagIndex,type Rule} from "./tag-rules";

type Tx=Prisma.TransactionClient;
const keys=z.array(z.string().min(1).max(200)).min(1).max(100).refine(v=>new Set(v).size===v.length);
const change=z.strictObject({
  revision:z.string().length(64),items:keys,operation:z.enum(["add","remove","share"]),
  tags:keys.optional(),mode:z.enum(modes),confirm:z.boolean(),
});

export async function tagState(tx:Tx,session:AuthSession){
  await authorizeShopSession(tx,session);
  const workspaceId=session.workspaceId,where={workspaceId};
  const [groups,shops,links,resources,designs,files]=await Promise.all([
    tx.shopGroup.findMany({where,orderBy:{name:"asc"}}),
    tx.authWorkspaceShop.findMany({where:{workspaceId,archivedAt:null},select:{id:true,name:true,etsyShopId:true},orderBy:{id:"asc"}}),
    tx.resourceGrant.findMany({where,select:{kind:true,resourceId:true,target:true},orderBy:{id:"asc"}}),
    libraryRows(tx,workspaceId),
    tx.skuDesign.findMany({where:{workspaceId,sku:{workspaceId,section:{workspaceId}}},select:{
      id:true,number:true,originalName:true,sku:{select:{code:true,section:{select:{id:true,homeShopId:true}}}}}}),
    tx.skuFile.findMany({where:{workspaceId,status:"uploaded",driveFileId:{not:null},sku:{workspaceId,section:{workspaceId}},design:{workspaceId}},
      select:{id:true,fileName:true,skuId:true,designId:true,design:{select:{skuId:true}},sku:{select:{code:true,section:{select:{id:true,homeShopId:true}}}}}}),
  ]);
  const tags=groups.map(g=>({id:g.id,name:g.name,shopIds:idsOf(g.shopIds)}));
  const all=[
    ...resources,
    ...designs.map(r=>({kind:"SkuDesign",id:r.id,name:r.sku.code+" · "+r.number+(r.originalName?" · "+r.originalName:""),home:r.sku.section.homeShopId})),
    ...files.filter(f=>f.skuId===f.design.skuId).map(f=>({kind:"SkuFile",id:f.id,name:f.sku.code+" · "+f.fileName,home:f.sku.section.homeShopId})),
  ];
  const byResource=new Map<string,string[]>();
  for(const link of links){
    const key=link.kind+":"+link.resourceId;
    const list=byResource.get(key)??[];
    list.push(link.target);
    byResource.set(key,list);
  }
  const shared=new Set(links.filter(l=>!["keep","private"].includes(parseRule(l.target)?.mode??"")).map(l=>l.kind+":"+l.resourceId));
  const inherited=new Set<string>();
  for(const design of designs)if(shared.has("Section:"+design.sku.section.id))inherited.add("SkuDesign:"+design.id);
  for(const file of files)if(shared.has("Section:"+file.sku.section.id)||shared.has("SkuDesign:"+file.designId))inherited.add("SkuFile:"+file.id);
  const rows=all.map(r=>{
    const key=r.kind+":"+r.id;
    const targets=byResource.get(key)??[];
    const policies=targets.filter(t=>t.startsWith(policyPrefix));
    const rule=policies.length===0?emptyRule:parseRule(policies[0]);
    if(!rule||policies.length>1)throw Error("invalid");
    return {...r,key,rule,inherited:inherited.has(key),links:targets.filter(t=>!t.startsWith(policyPrefix))};
  }).sort((a,b)=>a.key.localeCompare(b.key));
  const revision=createHash("sha256").update(JSON.stringify([workspaceId,tags,shops,links,rows.map(r=>[r.key,r.home,r.inherited])])).digest("hex");
  return {revision,tags,shops:shops.map(s=>({id:s.id,name:s.name||"#"+s.etsyShopId})),rows};
}
export type TagState=Awaited<ReturnType<typeof tagState>>;

export async function updateTags(session:AuthSession,input:unknown){
  const op=change.parse(input);
  const workspaceId=session.workspaceId;
  return db.$transaction(async tx=>{
    const state=await tagState(tx,session);
    if(state.revision!==op.revision)throw Error("stale");
    const known=new Set(state.tags.map(t=>t.id)),tags=op.tags??[];
    if(tags.some(id=>!known.has(id)) || (op.operation!=="share"&&!tags.length))throw Error("invalid");
    if(op.operation==="share" && !op.confirm)throw Error("confirm");
    const index=tagIndex(state.tags),shops=state.shops.map(s=>s.id);
    const records=new Map(state.rows.map(row=>[row.key,row]));
    for(const key of op.items){
      const item=records.get(key);
      if(!item)throw Error("invalid");
      const where={workspaceId,kind:item.kind,resourceId:item.id};
      let next:Rule;
      if(op.operation==="share"){
        next={mode:op.mode,labels:item.rule.labels,tags};
        const target=encodeRule(next);
        if(next.mode==="keep")throw Error("invalid");
        if(next.mode!=="private"||item.kind==="SkuFile"||item.kind==="SkuDesign")await assertSeparateRule(tx,workspaceId,item.kind,item.id);
        const before=[...item.links,encodeRule(item.rule)].flatMap(t=>audienceFor(t,index,shops));
        const after=new Set([item.home,...audienceFor(target,index,shops)]);
        const lost=[...new Set(before.filter(id=>!after.has(id)))];
        for(let i=0;i<lost.length;i+=300){
          if(await hasDraftDependency(tx,workspaceId,item.kind,item.id,lost.slice(i,i+300)))throw Error("drafts");
        }
        await tx.resourceGrant.deleteMany({where});
      }else{
        const labels=new Set(item.rule.labels);
        for(const id of tags)if(op.operation==="add")labels.add(id);else labels.delete(id);
        next={...item.rule,labels:[...labels].sort()};
        await tx.resourceGrant.deleteMany({where:{...where,target:{startsWith:policyPrefix}}});
      }
      // A shop-owned resource with no links is already private. Keep an
      // explicit private rule on catalog items to override the catalog default.
      if(next.labels.length || (next.mode!=="keep" && (next.mode!=="private"||item.home===null))){
        await tx.resourceGrant.create({data:{...where,target:encodeRule(next)}});
      }
    }
    await tx.teamEvent.create({data:{workspaceId,actorId:session.accountId,target:String(op.items.length),action:"tags."+op.operation}});
    return op.items.length;
  },{timeout:30000});
}
