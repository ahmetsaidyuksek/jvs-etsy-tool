import "server-only";
import {parseRule} from "../tag-rules";
import {createHash} from "node:crypto";
import {z} from "zod";
import type {Prisma,TrashEntry,Listing,SkuDesign,SkuFile} from "@/generated/prisma/client";
import type {AuthSession} from "@/lib/auth/store";
import {platformPrisma as db} from "@/lib/db";
import {getBusinessScope} from "@/lib/business-scope";
import {visibleResources} from "@/lib/resource-scope";
import {withAssigned,readAssigned,type Access} from "./delegate";
import {downloadFile,trashFile,uploadSmallFile} from "@/lib/drive";
import {formatSkuCode,nextFreeSkuNumber} from "@/lib/sections/code";
import {ensureSkuFolder} from "@/lib/sections/service";
import {designFileName} from "@/lib/uploads/naming";
import {MAX_DESIGNS_PER_SKU} from "@/lib/etsy/limits";
import {emptySnapshot,addRows,countsOf,expiresAtFrom,parseSnapshot,rowsOf,serializeSnapshot} from "@/lib/trash/model";

type Tx=Prisma.TransactionClient;
type Target=Pick<Access,"workspaceId"|"shopRecordId">;
const target=({workspaceId,shopRecordId}:Target)=>({workspaceId,shopRecordId});
const local=({workspaceId,shopRecordId}:Target)=>({workspaceId,homeShopId:shopRecordId});
const key=z.string().min(1).max(160);
const conflict=()=>new Error("File unavailable");
const files={status:"uploaded",driveFileId:{not:null}};
const roles=["designs.download","mockups.download"] as const;
const kinds=z.enum(["designs.upload","designs.delete","mockups.edit","trash.restore"]);

async function boundary() {
  const scope=await getBusinessScope();
  if(!scope.delegated || !scope.shopRecordId)throw conflict();
  return {...scope.delegated,grants:scope.grants};
}

async function colorScope(workspaceId:string) {
  const {grants}=await boundary();
  return {color:{workspaceId},...(grants?.MockupColor ? {colorId:{in:grants.MockupColor}} : {})};
}

async function exclusive(tx:Tx,access:Target,kind:"Section"|"LibraryMockup",resourceId:string) {
  const rows=await tx.resourceGrant.findMany({where:{workspaceId:access.workspaceId,kind,resourceId},select:{target:true}});
  if(rows.some(row=>!["keep","private"].includes(parseRule(row.target)?.mode??"")))throw conflict();
}

async function privateSku(tx:Tx,access:Target,id:string) {
  const {workspaceId}=access;
  const sku=await tx.sku.findFirstOrThrow({
    where:{id,workspaceId,section:local(access),listings:{none:{}},generatedMockups:{none:{}}},
    select:{id:true,sectionId:true,code:true,driveFolderId:true,designs:{orderBy:{number:"desc"},select:{id:true,number:true,workspaceId:true,inkTone:true}}},
  });
  if(sku.designs.some(d=>d.workspaceId!==workspaceId))throw conflict();
  await exclusive(tx,access,"Section",sku.sectionId);
  const children=await tx.skuFile.findMany({where:{workspaceId,skuId:id},select:{id:true}});
  if(await tx.resourceGrant.findFirst({where:{workspaceId,OR:[
    {kind:"SkuDesign",resourceId:{in:sku.designs.map(d=>d.id)}},
    {kind:"SkuFile",resourceId:{in:children.map(f=>f.id)}},
  ]},select:{id:true}}))throw conflict();
  return sku;
}

function restorable(keys:Access["keys"],kind:string) {
  if(!keys.includes("trash.restore"))return false;
  if(kind==="listing") return keys.includes("listings.view")&&keys.includes("listings.delete");
  return kind==="design"&&keys.includes("designs.view")&&keys.includes("designs.delete");
}

export async function filePanel(session:AuthSession,id:string,keys:Access["keys"]) {
  const designs=keys.includes("designs.view") ? await readAssigned(session,id,"designs.view",async access=>{
    const {grants}=await boundary();
    const {workspaceId,shopRecordId}=access;
    return db.section.findMany({
      where:{workspaceId,...visibleResources("Section",shopRecordId,grants)},
      orderBy:{name:"asc"},
      select:{id:true,name:true,homeShopId:true,skus:{where:{workspaceId},orderBy:{number:"asc"},
        select:{id:true,code:true,designs:{where:{workspaceId},orderBy:{number:"asc"},
          select:{id:true,number:true,files:{where:{workspaceId,...files,sku:{workspaceId,section:{workspaceId,...visibleResources("Section",shopRecordId,grants)}}},select:{id:true,fileName:true}}}}}}},
    });
  }) : [];
  const mockups=keys.includes("mockups.view") ? await readAssigned(session,id,"mockups.view",async access=>{
    const {grants}=await boundary();
    return db.libraryMockup.findMany({
      where:{workspaceId:access.workspaceId,...files,...await colorScope(access.workspaceId),...visibleResources("LibraryMockup",id,grants)},orderBy:{fileName:"asc"},
      select:{id:true,fileName:true,homeShopId:true,viewLabel:true,viewNote:true},
    });
  }) : [];
  const trash=keys.includes("trash.restore") ? await readAssigned(session,id,"trash.restore",async access=>{
    const eligible=["listing","design"].filter(kind=>restorable(access.keys,kind));
    const entries=await db.trashEntry.findMany({
      where:{...target(access),kind:{in:eligible},expiresAt:{gt:new Date()},driveFileIds:"[]",driveFolderIds:"[]",etsyDraftsDeleted:"[]"},
      orderBy:{deletedAt:"desc"},
    });
    const result=[];
    for(const entry of entries){
      try{
        const snap=validatedSnapshot(entry,access);
        if(snap.kind==="design") await privateSku(db,access,snap.design.skuId);
        result.push({id:entry.id,label:entry.label,expiresAt:entry.expiresAt});
      }catch{continue}
    }
    return result;
  }) : [];
  return {designs,mockups,trash};
}

const drive={downloadFile,trashFile,uploadSmallFile,ensureSkuFolder};

async function fileRef(access:Access,kind:typeof roles[number],record:string) {
  const {workspaceId,shopRecordId}=access;
  const {grants}=await boundary();
  if(kind==="mockups.download")return db.libraryMockup.findFirstOrThrow({
    where:{id:record,...files,workspaceId,...await colorScope(workspaceId),...visibleResources("LibraryMockup",shopRecordId,grants)},
    select:{driveFileId:true,fileName:true},
  });
  const row=await db.skuFile.findFirstOrThrow({
    where:{id:record,workspaceId,...files,sku:{workspaceId,section:{workspaceId,...visibleResources("Section",shopRecordId,grants)}},design:{workspaceId}},
    select:{driveFileId:true,fileName:true,skuId:true,design:{select:{skuId:true}}},
  });
  if(row.skuId!==row.design.skuId)throw conflict();
  return row;
}

export function assignedDownload(session:AuthSession,id:string,type:unknown,input:unknown,client=drive){
  const action=z.enum(roles).parse(type);
  const record=key.parse(input);
  return withAssigned(session,id,action,async access=>{
    const {driveFileId,fileName}=await fileRef(access,action,record);
    if(!driveFileId)throw conflict();
    const {recheck}=await boundary();
    await recheck();
    const {body}=await client.downloadFile(driveFileId,100*1024*1024);
    await recheck();
    if((await fileRef(access,action,record)).driveFileId!==driveFileId)throw conflict();
    return {body,fileName};
  });
}

async function privateMockup(tx:Tx,access:Target,id:string) {
  await exclusive(tx,access,"LibraryMockup",id);
  if(await tx.generatedMockup.findFirst({where:{blankMockupId:id},select:{id:true}}))throw conflict();
  return tx.libraryMockup.findFirstOrThrow({where:{...local(access),id,...files,...await colorScope(access.workspaceId),links:{none:{}}},select:{id:true}});
}

async function removeDesign(tx:Tx,access:Access,id:string) {
  const {workspaceId}=access;
  const design=await tx.skuDesign.findFirstOrThrow({where:{workspaceId,id}});
  const sku=await privateSku(tx,access,design.skuId);
  const assets=await tx.skuFile.findMany({where:{designId:id}});
  if(sku.designs[0]?.id!==id || assets.some(file=>file.workspaceId!==workspaceId || file.skuId!==sku.id || file.status!=="uploaded")) throw conflict();
  const linkedAssetIds=assets.flatMap(file=>file.driveFileId?[file.driveFileId]:[]);
  if(await tx.generatedMockup.findFirst({where:{designId:id},select:{id:true}}) ||
     await tx.listingImage.findFirst({where:{driveFileId:{in:linkedAssetIds}},select:{id:true}}))throw conflict();
  const snap=emptySnapshot();
  snap.meta={designSkuId:sku.id,designNumber:design.number};
  addRows(snap,"SkuDesign",[design]);
  addRows(snap,"SkuFile",assets);
  // Keep the Drive originals untouched. Only this local design is removed.
  await tx.trashEntry.create({data:{...target(access),kind:"design",label:sku.code+" · "+design.number,summary:JSON.stringify(countsOf(snap)),snapshot:serializeSnapshot(snap),expiresAt:expiresAtFrom(new Date())}});
  await tx.skuDesign.delete({where:{id,workspaceId,skuId:sku.id}});
  await refresh(tx,access,sku.id);
}

async function refresh(tx:Tx,access:Target,skuId:string) {
  const {workspaceId}=access;
  const rows=await tx.skuDesign.findMany({where:{workspaceId,skuId},select:{inkTone:true,files:{where:{skuId,workspaceId,role:"front",...files},select:{id:true}}}});
  const inkTone=rows.length && rows.every(r=>r.inkTone===rows[0].inkTone)?rows[0].inkTone:"any";
  const status=rows.length && rows.every(r=>r.files.length)?"ready":"draft";
  await tx.sku.update({where:{workspaceId,id:skuId,section:local(access)},data:{inkTone,status}});
}

function validatedSnapshot(entry:TrashEntry,access:Access) {
  const {workspaceId,shopRecordId}=access;
  if(!restorable(access.keys,entry.kind) || entry.workspaceId!==workspaceId || entry.shopRecordId!==shopRecordId ||
    entry.driveFileIds!=="[]" || entry.driveFolderIds!=="[]" || entry.etsyDraftsDeleted!=="[]" || entry.expiresAt<=new Date())throw conflict();
  const snap=parseSnapshot(entry.snapshot);
  const tables=Object.keys(snap.rows);
  if(snap.patches.length)throw conflict();
  if(entry.kind==="listing"){
    const rows=rowsOf(snap,"Listing");
    const listing=rows[0] as unknown as Listing;
    if(tables.length!==1 || rows.length!==1 || listing.workspaceId!==workspaceId || listing.shopRecordId!==shopRecordId ||
      listing.origin!=="app" || listing.state!=="draft" || listing.syncStatus!=="local" || listing.etsyListingId || listing.etsyCreatedAt ||
      listing.skuId || listing.sectionId || listing.videoDriveFileId || listing.etsyVideoId)throw conflict();
    return {kind:"listing" as const,listing};
  }
  const designs=rowsOf(snap,"SkuDesign");
  const design=designs[0] as unknown as SkuDesign;
  const assets=rowsOf(snap,"SkuFile") as unknown as SkuFile[];
  if(tables.some(t=>!["SkuDesign","SkuFile"].includes(t)) || designs.length!==1 ||
     design.workspaceId!==workspaceId || !design.skuId || design.skuId!==snap.meta.designSkuId ||
     assets.some(f=>f.workspaceId!==workspaceId || f.designId!==design.id || f.skuId!==design.skuId || f.status!=="uploaded"))throw conflict();
  return {kind:"design" as const,design,assets};
}

async function restore(tx:Tx,access:Access,id:string) {
  const entry=await tx.trashEntry.findFirstOrThrow({where:{id,...target(access)}});
  const snapshot=validatedSnapshot(entry,access);
  if(snapshot.kind==="listing"){
    const row=snapshot.listing;
    if(row.profileId){
      if(!access.keys.includes("profiles.use"))throw conflict();
      const {grants}=await boundary();
      await tx.listingProfile.findFirstOrThrow({where:{id:row.profileId,workspaceId:access.workspaceId,...visibleResources("ListingProfile",access.shopRecordId,grants)},select:{id:true}});
    }
    await tx.listing.createMany({data:[row]});
  }else{
    const {design,assets}=snapshot;
    const sku=await privateSku(tx,access,design.skuId);
    if(sku.designs.length>=MAX_DESIGNS_PER_SKU || (sku.designs[0]?.number??0)+1!==design.number)throw conflict();
    await tx.skuDesign.createMany({data:[design]});
    if(assets.length)await tx.skuFile.createMany({data:assets});
    await refresh(tx,access,sku.id);
  }
  await tx.trashEntry.delete({where:{id,...target(access)}});
}

function imageExtension(data:Buffer,type:string){
  if(type==="image/png" && data.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")))return "png";
  if(type==="image/jpeg" && data[0]===255 && data[1]===216 && data[2]===255)return "jpg";
  if(type==="image/webp" && data.toString("ascii",0,4)==="RIFF" && data.toString("ascii",8,12)==="WEBP")return "webp";
  throw conflict();
}

// Do not trigger scoped section projections from a transaction. They read
// shop overrides through another connection and can block this writer.
async function reserve(access:Access,sectionId:string){
  return db.$transaction(async tx=>{
    const {workspaceId}=access;
    const where={...local(access),id:sectionId};
    const section=await tx.section.findFirstOrThrow({where,select:{code:true,nextSkuNumber:true}});
    await exclusive(tx,access,"Section",sectionId);
    const taken=await tx.sku.findMany({where:{workspaceId,sectionId},select:{number:true}});
    const number=nextFreeSkuNumber(taken.map(row=>row.number));
    const code=formatSkuCode(section.code,number);
    const sku=await tx.sku.create({data:{workspaceId,sectionId,number,code,displayName:code},select:{id:true}});
    if(number>=section.nextSkuNumber) await tx.section.update({where,data:{nextSkuNumber:number+1}});
    return sku.id;
  });
}

async function upload(access:Access,record:string,form:FormData,client:typeof drive){
  const file=form.get("file");
  if(!(file instanceof File) || file.size<12 || file.size>4*1024*1024)throw conflict();
  const data=Buffer.from(await file.arrayBuffer());
  const ext=imageExtension(data,file.type);
  const {workspaceId}=access;
  const {recheck}=await boundary();
  const newSku=form.get("new")==="1";
  await recheck();
  const skuId=newSku?await reserve(access,record):record;
  let uploaded:string|undefined;
  try{
    const sku=await privateSku(db,access,skuId);
    const number=(sku.designs[0]?.number??0)+1;
    if(number>MAX_DESIGNS_PER_SKU)throw conflict();
    await recheck();
    const {driveFolderId}=await client.ensureSkuFolder(skuId);
    const name=designFileName(sku.code,number,"front",ext);
    await recheck();
    const current=await privateSku(db,access,skuId);
    if(current.code!==sku.code || current.driveFolderId!==driveFolderId ||
       await db.sku.findFirst({where:{driveFolderId,id:{not:skuId}},select:{id:true}}))throw conflict();
    uploaded=(await client.uploadSmallFile({name,parentId:driveFolderId,mimeType:file.type,data})).id;
    await recheck();
    const driveFileId=uploaded;
    await db.$transaction(async tx=>{
      const latest=await privateSku(tx,access,skuId);
      if(latest.code!==sku.code || latest.driveFolderId!==driveFolderId || (latest.designs[0]?.number??0)+1!==number)throw conflict();
      const design=await tx.skuDesign.create({data:{workspaceId,skuId,number,originalName:file.name.slice(0,255)}});
      await tx.skuFile.create({data:{workspaceId,skuId,designId:design.id,role:"front",fileName:name,originalName:design.originalName,
        status:"uploaded",driveFileId,mimeType:file.type,sizeBytes:data.length,contentHash:createHash("sha256").update(data).digest("hex")}});
      await refresh(tx,access,skuId);
    });
  }catch(error){
    if(uploaded)await client.trashFile(uploaded).catch(()=>undefined);
    if(newSku)await db.sku.deleteMany({where:{workspaceId,id:skuId,section:local(access),designs:{none:{}},files:{none:{}},listings:{none:{}},generatedMockups:{none:{}}}});
    throw error;
  }
}

export function mutateAssignedFile(session:AuthSession,id:string,form:FormData,client=drive){
  const action=kinds.parse(form.get("action"));
  const record=key.parse(form.get("record"));
  return withAssigned(session,id,action,async access=>{
    const {recheck}=await boundary();
    if(action==="designs.upload")return upload(access,record,form,client);
    await recheck();
    await db.$transaction(async tx=>{
      if(action==="trash.restore")return restore(tx,access,record);
      if(action==="designs.delete")return removeDesign(tx,access,record);
      await privateMockup(tx,access,record);
      await tx.libraryMockup.update({where:{id:record,...local(access)},data:{
        viewLabel:z.string().trim().min(1).max(60).parse(form.get("label")),
        viewNote:z.string().trim().max(500).parse(form.get("note")),
      }});
    });
  });
}
