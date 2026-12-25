import { fixedRole } from "./roles";
import "server-only";
import type { Prisma,TeamAssignment,TeamRole } from "@/generated/prisma/client";
import type { AuthSession } from "@/lib/auth/store";
import { platformPrisma as db } from "@/lib/db";
import { authorizeShopSession } from "@/lib/etsy/shop-registry";
import { effectivePermissions,missingPermissions,availablePermissions,type Permission } from "./permissions";
import { shopGrants, visibleResources } from "@/lib/resource-scope";
import { emptySnapshot,addRows,countsOf,serializeSnapshot,TRASH_RETENTION_DAYS,DAY_MS } from "@/lib/trash/model";
import { sectionNameSchema,sectionCodeSchema } from "@/lib/sections/types";
import { z } from "zod";

type Tx=Prisma.TransactionClient;
export function grantDetails(row:TeamAssignment & {role:TeamRole|null}){
  if(row.roleId && (row.role?.workspaceId!==row.workspaceId || row.role.shopRecordId!==row.shopRecordId))return null;
  const builtin=fixedRole(row.fixedRole);
  if(row.fixedRole && (!builtin || row.roleId || row.overrides!=="{}"))return null;
  const keys=effectivePermissions(builtin?.permissions??row.role?.permissions??"[]",row.overrides).filter(key=>availablePermissions.includes(key));
  if(!keys.length||missingPermissions(keys).length)return null;
  return {keys,isAdmin:builtin?.id==="fixed:admin",roleName:builtin?.name??row.role?.name??null};
}
export async function assignments(tx:Tx,session:AuthSession,id?:string){
  if(!session.emailVerified||!session.mfaVerifiedAt) return [];
  await authorizeShopSession(tx,session);
  const now=new Date();
  // Composite membership lookups expand to several parameters per row.
  // Use bounded, stable pages even when a member has thousands of assignments.
  const page=(skip:number)=>tx.teamAssignment.findMany({
    skip,take:160,orderBy:[{workspaceId:"asc"},{shopRecordId:"asc"}],
    where:{accountId:session.accountId,shopRecordId:id,workspaceId:{not:session.workspaceId},
      membership:{role:"member",suspendedAt:null,account:{emailVerifiedAt:{not:null},sessions:{some:{
        tokenHash:session.tokenHash,mfaVerifiedAt:{not:null},accountVersion:session.version,expiresAt:{gt:now}
      }}}},OR:[{expiresAt:null},{expiresAt:{gt:now}}]},
    include:{role:true,membership:{select:{workspace:{select:{name:true}}}}}
  });
  const rows=await page(0);
  while(rows.length && rows.length%160===0){
    const next=await page(rows.length);
    if(!next.length)break;
    rows.push(...next);
  }
  if(!rows.length)return [];
  const lookup=(batch:typeof rows)=>{
    const byWorkspace=new Map<string,string[]>();
    for(const {workspaceId,shopRecordId} of batch){
      const ids=byWorkspace.get(workspaceId)??[];
      ids.push(shopRecordId);
      byWorkspace.set(workspaceId,ids);
    }
    return tx.authWorkspaceShop.findMany({where:{archivedAt:null,
      OR:[...byWorkspace].map(([workspaceId,ids])=>({workspaceId,id:{in:ids}}))},
      select:{workspaceId:true,id:true,name:true,etsyShopId:true,source:true}});
  };
  const byId=new Map<string,Awaited<ReturnType<typeof lookup>>[number]>();
  for(let i=0;i<rows.length;i+=300){
    for(const item of await lookup(rows.slice(i,i+300)))byId.set(item.id,item);
  }
  return rows.flatMap(row=>{
    const shop=byId.get(row.shopRecordId);
    if(!shop || shop.workspaceId!==row.workspaceId || (shop.source!=="managed" && !(shop.source==="legacy" && shop.workspaceId==="owner")))return [];
    const grant=grantDetails(row);
    if(!grant)return [];
    return [{shopRecordId:shop.id,workspaceId:shop.workspaceId,name:shop.name||"#"+shop.etsyShopId,
      ...grant,workspace:row.membership.workspace.name,expiresAt:row.expiresAt}];
  });
}
export async function assignedShops(session:AuthSession){return assignments(db,session)}
export type Access=Awaited<ReturnType<typeof assignments>>[number];
async function run<T>(session:AuthSession,id:string,permission:Permission|null,work:(tx:Tx,access:Access)=>Promise<T>){
  return db.$transaction(async tx=>{
    const [access]=await assignments(tx,session,id);
    const actorId=session.accountId;
    if(!access || (permission && !access.keys.includes(permission))){
      const known=await tx.teamAssignment.findFirst({where:{accountId:actorId,shopRecordId:id},select:{workspaceId:true}});
      await tx.teamEvent.create({data:{workspaceId:known?.workspaceId??session.workspaceId,actorId,target:"assigned",shopRecordId:known?id:null,action:permission??"open",result:"denied"}});
      return null;
    }
    const result=await work(tx,access);
    if(permission)await tx.teamEvent.create({data:{workspaceId:access.workspaceId,actorId,shopRecordId:id,action:permission,target:"assigned"}});
    return result;
  },{timeout:15000});
}

export function memberView(session:AuthSession,id:string,exporting=false){
  return run(session,id,exporting?"sales.export":null,async(tx,access)=>{
    const {workspaceId,shopRecordId,keys}=access;
    const has=(key:Permission)=>keys.includes(key);
    const where={workspaceId,shopRecordId};
    const orders=has("sales.details")?await tx.saleOrder.findMany({where,orderBy:{createdAt:"desc"},take:exporting?undefined:100,
      select:{id:true,createdAt:true,status:true,totalCents:has("sales.revenue"),currency:has("sales.revenue")}}):[];
    if(exporting)return {access,orders};
    const grants=await shopGrants(tx,workspaceId,shopRecordId,has("resources.use"),true);
    const visible=(kind:"ListingProfile"|"LibraryMockup"|"Section")=>({workspaceId,...visibleResources(kind,shopRecordId,has("resources.use")?grants:{})});
    const summary=has("sales.revenue")?await tx.saleOrder.groupBy({by:["currency"],where:{...where,isPaid:true},_sum:{totalCents:true,refundCents:true}}):[];
    const costs=has("sales.cost")?await tx.authWorkspaceShopExpense.findMany({where,orderBy:{to:"desc"},take:20}):[];
    const finances=await Promise.all(costs.map(async c=>{
      const cost=Number(c.etsyFees+c.production+c.shipping+c.ads+c.other);
      const paid=has("sales.profit")?await tx.saleOrder.aggregate({where:{...where,currency:c.currency,isPaid:true,createdAt:{gte:new Date(c.from),lt:new Date(+new Date(c.to)+DAY_MS)}},_sum:{totalCents:true,refundCents:true}}):null;
      return {from:c.from,to:c.to,currency:c.currency,cost,profit:paid?(paid._sum.totalCents??0)-(paid._sum.refundCents??0)-cost:null};
    }));
    const snapshot=has("sections.view")?await tx.authWorkspaceShopSetting.findFirst({where:{...where,key:"etsy.sections.v1"},select:{value:true}}):null;
    return {access,orders,summary,finances,
      count:has("sales.count")?await tx.saleOrder.count({where}):null,
      listings:has("listings.view")?await tx.listing.findMany({where,orderBy:{updatedAt:"desc"},take:100,
        select:{id:true,title:true,state:true,description:true,origin:true,etsyListingId:true,price:has("listings.price"),currencyCode:has("listings.price")}}):[],
      sections:snapshot?z.object({sections:z.array(z.object({title:z.string()}))}).parse(JSON.parse(snapshot.value)).sections:null,
      folders:has("designs.view")?await tx.section.findMany({where:visible("Section"),select:{id:true,name:true,code:true,homeShopId:true,skus:{where:{workspaceId},select:{code:true,status:true}}}}):[],
      profiles:has("profiles.use")?await tx.listingProfile.findMany({where:{...visible("ListingProfile"),isActive:true},select:{id:true,name:true}}):[],
      templates:has("mockups.view")?await tx.libraryMockup.findMany({where:{...visible("LibraryMockup"),color:{workspaceId},
        ...(grants.MockupColor?{colorId:{in:grants.MockupColor}}:{})},select:{fileName:true,viewLabel:true}}):[],
      resources:has("resources.use")?await tx.catalogModel.findMany({where:{workspaceId,id:{in:grants.CatalogModel??[]}},select:{name:true,code:true}}):[],
      settings:has("settings.view")?await tx.authWorkspaceShopSetting.findMany({where:{...where,key:{in:["default_shipping_profile_id","default_return_policy_id","default_readiness_state_id","default_production_partner_ids"]}},select:{key:true,value:true}}):[],
      events:has("activity.shop")||has("activity.own")?await tx.teamEvent.findMany({where:{...where,...(has("activity.shop")?{}:{actorId:session.accountId})},select:{action:true,result:true,createdAt:true},orderBy:{createdAt:"desc"},take:50}):[]
    };
  });
}

const op=z.enum(["listings.create","listings.edit","listings.price","listings.delete","designs.folder","designs.edit","profiles.create"]);
const title=z.string().trim().min(1).max(140);
const price=z.coerce.number().int().min(1).max(100000000);
export function changeAssigned(session:AuthSession,id:string,form:FormData){
  const action=op.parse(form.get("action"));
  return run(session,id,action,async(tx,access)=>{
    const {workspaceId,shopRecordId}=access;
    const home={workspaceId,homeShopId:shopRecordId};
    const record=String(form.get("record")??"");
    if(action==="designs.folder"){
      await tx.section.create({data:{...home,name:sectionNameSchema.parse(form.get("name")),code:sectionCodeSchema.parse(form.get("code"))}});
    }else if(action==="designs.edit"){
      await tx.section.update({where:{...home,id:record},data:{tags:JSON.stringify(z.array(z.string().trim().min(1).max(20)).max(13).parse(String(form.get("tags")).split(",").filter(Boolean)))}});
    }else if(action==="profiles.create"){
      await tx.listingProfile.create({data:{...home,name:title.parse(form.get("name")),description:"",price:price.parse(form.get("price")),isActive:false}});
    }else if(action==="listings.create"){
      const profileId=String(form.get("profile")??"");
      const grants=access.keys.includes("resources.use")?await shopGrants(tx,workspaceId,shopRecordId):{};
      if(profileId && !access.keys.includes("profiles.use"))throw Error("Permission required");
      const profile=profileId?await tx.listingProfile.findFirstOrThrow({where:{workspaceId,id:profileId,isActive:true,...visibleResources("ListingProfile",shopRecordId,grants)},select:{price:true,description:true}}):null;
      const draftPrice = access.keys.includes("listings.price") && form.get("price") ? price.parse(form.get("price")) : 0;
      await tx.listing.create({data:{workspaceId,shopRecordId,title:title.parse(form.get("name")),description:profile?.description??"",price:profile?.price??draftPrice,profileId:profileId||null}});
    }else{
      const where={id:record,workspaceId,shopRecordId,origin:"app",state:"draft",AND:[{etsyListingId:null}]};
      if(action==="listings.delete"){
        const listing=await tx.listing.findFirstOrThrow({where:{...where,images:{none:{}},variations:{none:{}},translations:{none:{}}}});
        const snap=emptySnapshot(); addRows(snap,"Listing",[listing]);
        await tx.trashEntry.create({data:{workspaceId,shopRecordId,kind:"listing",label:listing.title,summary:JSON.stringify(countsOf(snap)),snapshot:serializeSnapshot(snap),expiresAt:new Date(Date.now()+TRASH_RETENTION_DAYS*DAY_MS)}});
        await tx.listing.delete({where});
      }else await tx.listing.update({where,data:action==="listings.edit"?{title:title.parse(form.get("name")),description:z.string().max(20000).parse(form.get("description"))}:{price:price.parse(form.get("price"))}});
    }
    return true;
  });
}
