import "server-only";
import {assertSeparateRule} from "./tag-hierarchy";
import { parseRule,policyPrefix } from "./tag-rules";
import type { Prisma } from "@/generated/prisma/client";
import { platformPrisma } from "@/lib/db";
import { idsOf } from "./shop-groups";
import { authorizeShopSession } from "@/lib/etsy/shop-registry";
import type { AuthSession } from "@/lib/auth/store";
import { resourceKinds, type ResourceKind } from "./resource-scope";
type Tx=Prisma.TransactionClient;
type Resource={kind:ResourceKind;id:string;name:string;home:string|null};
export async function libraryRows(tx:Tx,workspaceId:string):Promise<Resource[]>{
  const where={workspaceId},named={name:true,id:true},owned={...named,homeShopId:true};
  const [folders,profiles,mockups,models,colors,suppliers]=await Promise.all([
    tx.section.findMany({where,select:{...owned,code:true}}),
    tx.listingProfile.findMany({where,select:owned}),
    tx.libraryMockup.findMany({where,select:{id:true,homeShopId:true,fileName:true,viewLabel:true}}),
    tx.catalogModel.findMany({where,select:{...named,code:true}}),
    tx.mockupColor.findMany({where,select:named}),
    tx.catalogSupplier.findMany({where,select:named}),
  ]);
  return [
    ...folders.map(f=>({kind:"Section" as const,id:f.id,name:f.name+" · "+f.code,home:f.homeShopId})),
    ...profiles.map(p=>({kind:"ListingProfile" as const,id:p.id,name:p.name,home:p.homeShopId})),
    ...mockups.map(m=>({kind:"LibraryMockup" as const,id:m.id,name:m.viewLabel||m.fileName,home:m.homeShopId})),
    ...models.map(m=>({kind:"CatalogModel" as const,id:m.id,name:m.name+" "+m.code,home:null})),
    ...colors.map(c=>({kind:"MockupColor" as const,id:c.id,name:c.name,home:null})),
    ...suppliers.map(s=>({kind:"CatalogSupplier" as const,id:s.id,name:s.name,home:null}))
  ];
}
export async function resourceNames(tx:Tx,workspaceId:string):Promise<Map<string,string>>{
  return new Map((await libraryRows(tx,workspaceId)).map(r=>[r.kind+":"+r.id,r.name]));
}
export async function libraryEvidence(tx:Tx,workspaceId:string){
  const where={workspaceId};
  const [listings,links,generated,configs,legacy,sections]=await Promise.all([
    tx.listing.findMany({where,select:{shopRecordId:true,sectionId:true,profileId:true,skuRef:{select:{sectionId:true}},state:true,title:true}}),
    tx.shopSection.findMany({where,select:{shopRecordId:true,sectionId:true}}),
    tx.generatedMockup.findMany({where,select:{shopRecordId:true,profileId:true,sku:{select:{sectionId:true}},blankMockupId:true}}),
    tx.shopProfileConfig.findMany({where,select:{shopRecordId:true,profileId:true}}),
    tx.authWorkspaceShop.findFirst({where:{workspaceId,source:"legacy"},select:{id:true}}),
    tx.section.findMany({where:{workspaceId,etsySectionId:{not:null}},select:{id:true}})
  ]);
  const evidence=new Map<string,Set<string>>();
  const drafts=new Map<string,Map<string,string[]>>();
  function note(kind:ResourceKind,id:string|null|undefined,shop:string,title?:string){
    if(!id||!shop)return;
    const key=kind+":"+id;
    if(!evidence.has(key))evidence.set(key,new Set());
    evidence.get(key)!.add(shop);
    if(!title)return;
    if(!drafts.has(key))drafts.set(key,new Map());
    const list=drafts.get(key)!;
    list.set(shop,[...(list.get(shop)??[]),title]);
  }
  for(const l of listings){
    const title=l.state==="draft"?l.title:undefined;
    note("Section",l.sectionId,l.shopRecordId,title);
    if(l.skuRef?.sectionId!==l.sectionId)note("Section",l.skuRef?.sectionId,l.shopRecordId,title);
    note("ListingProfile",l.profileId,l.shopRecordId,title);
  }
  for(const link of links)note("Section",link.sectionId,link.shopRecordId);
  for(const g of generated){
    note("Section",g.sku.sectionId,g.shopRecordId);
    note("ListingProfile",g.profileId,g.shopRecordId);
    note("LibraryMockup",g.blankMockupId,g.shopRecordId);
  }
  for(const c of configs)note("ListingProfile",c.profileId,c.shopRecordId);
  if(legacy)for(const s of sections)note("Section",s.id,legacy.id);
  return {evidence,drafts};
}

export async function hasDraftDependency(tx:Tx,workspaceId:string,kind:string,resourceId:string,affected:string[]){
  if(!affected.length)return false;
  const where={workspaceId,shopRecordId:{in:affected},state:"draft"};
  if(kind==="Section")return !!await tx.listing.findFirst({where:{...where,OR:[{sectionId:resourceId},{skuRef:{sectionId:resourceId}}]},select:{id:true}});
  if(kind==="ListingProfile")return !!await tx.listing.findFirst({where:{...where,profileId:resourceId},select:{id:true}});
  if(kind==="LibraryMockup")return !!await tx.profileMockupLink.findFirst({where:{workspaceId,libraryMockupId:resourceId,profile:{listings:{some:where}}},select:{id:true}});
  return false;
}
export async function manageResource(session:AuthSession,kind:ResourceKind,resourceId:string,action:string,target:string){
  if(!resourceKinds.includes(kind)||target.startsWith(policyPrefix))throw Error("Invalid resource");
  const workspaceId=session.workspaceId;
  return platformPrisma.$transaction(async tx=>{
    await authorizeShopSession(tx,session);
    const item=(await libraryRows(tx,workspaceId)).find(r=>r.id===resourceId && r.kind===kind);
    if(!item)throw Error("No such resource");
    const groups=await tx.shopGroup.findMany({where:{workspaceId}});
    const shopIds=(await tx.authWorkspaceShop.findMany({where:{workspaceId,archivedAt:null},select:{id:true}})).map(s=>s.id);
    const members=(t:string)=>t.startsWith("shop:")?[t.slice(5)]:idsOf(groups.find(g=>"group:"+g.id===t)?.shopIds??"[]");
    const shopId=target.slice(5);
    const direct=target.startsWith("shop:")&&shopIds.includes(shopId);
    if(action!=="remove"&&!direct&&!groups.some(g=>"group:"+g.id===target))throw Error("Invalid target");
    const where={workspaceId,kind,resourceId};
    const policy=await tx.resourceGrant.findFirst({where:{...where,target:{startsWith:policyPrefix}}});
    if(action==="share" && policy && parseRule(policy.target)?.mode!=="keep")throw Error("Managed by tags");
    if(action==="assign"&&item.home===""&&direct){
      const {evidence}=await libraryEvidence(tx,workspaceId);
      const existing=evidence.get(kind+":"+resourceId)??new Set<string>();
      if(existing.size>0&&!existing.has(shopId))return "conflict";
      const update={where:{workspaceId,id:resourceId,homeShopId:""},data:{homeShopId:shopId}};
      if(kind==="Section")await tx.section.update(update);
      if(kind==="ListingProfile")await tx.listingProfile.update(update);
      if(kind==="LibraryMockup")await tx.libraryMockup.update(update);
      // Preserve established use in additional stores without moving any files.
      for(const id of existing)if(id!==shopId)await tx.resourceGrant.upsert({where:{workspaceId_kind_resourceId_target:{...where,target:"shop:"+id}},create:{...where,target:"shop:"+id},update:{}});
    }else if(action==="share" && (!direct||item.home!==shopId)){
      await assertSeparateRule(tx,workspaceId,kind,resourceId);
      await tx.resourceGrant.upsert({where:{workspaceId_kind_resourceId_target:{...where,target}},create:{...where,target},update:{}});
    }else if(action==="remove"){
      const other=await tx.resourceGrant.findMany({where:{...where,target:{not:target}}});
      const keep=new Set([item.home,...other.flatMap(g=>members(g.target))]);
      const affected=members(target).filter(id=>!keep.has(id));
      if(await hasDraftDependency(tx,workspaceId,kind,resourceId,affected))return "drafts";
      await tx.resourceGrant.deleteMany({where:{...where,target}});
    }else throw Error("Invalid operation");
    await tx.teamEvent.create({data:{workspaceId,actorId:session.accountId,target:kind+":"+resourceId,shopRecordId:direct?shopId:null,action:"resource."+action}});
    return "saved";
  },{timeout:15000});
}
