import "server-only";
import { prisma,platformPrisma } from "@/lib/db";
import { copyFile, createFolder, trashFile } from "@/lib/drive";
import { ensureDesignsFolder,ensureFeatureFolder } from "@/lib/drive/feature-folders";
import { copyProfile } from "@/lib/profile-media/copy-profile";
import { formatSkuCode,suggestSectionCode } from "@/lib/sections/code";
import { getBusinessScope } from "./business-scope";
import type { ResourceKind } from "./resource-scope";

export async function copyToCurrentShop(kind:ResourceKind,resourceId:string){
  const {workspaceId,shopRecordId,grants}=await getBusinessScope();
  if(!shopRecordId||!grants?.[kind]?.includes(resourceId))throw Error("Select a linked destination");
  if(kind==="ListingProfile"){
    const copy=await copyProfile(resourceId,{withMedia:true});
    if(!copy)throw Error("Profile no longer linked");
    return copy.warnings.length||copy.skippedRows?"partial":"copied";
  }
  if(kind==="LibraryMockup"){
    const original=await prisma.libraryMockup.findUniqueOrThrow({where:{id:resourceId,status:"uploaded"}});
    if(!original.driveFileId)throw Error("Source not ready");
    const folder=await ensureFeatureFolder("mockupLibrary");
    const file=await copyFile(original.driveFileId,original.fileName,folder);
    try{
      await prisma.libraryMockup.create({data:{...original,id:undefined,homeShopId:shopRecordId,driveFileId:file.id,createdAt:new Date(),updatedAt:new Date()}});
    }catch(e){await trashFile(file.id).catch(()=>{}); throw e;}
    return "copied";
  }
  if(kind!=="Section")throw Error("Unsupported copy");
  const source=await prisma.section.findUniqueOrThrow({where:{id:resourceId},
    include:{skus:{include:{designs:{include:{files:true}}}}}});
  const codes=await platformPrisma.section.findMany({where:{workspaceId},select:{code:true}});
  const code=suggestSectionCode(source.name,codes.map(s=>s.code));
  const name=source.name.slice(0,16)+" "+code;
  const hasFiles=source.skus.some(s=>s.designs.some(d=>d.files.length));
  const folder=hasFiles?await createFolder(name,await ensureDesignsFolder(source.categoryId)):null;
  try {
    const files=new Map<string,string>(),folders=new Map<string,string>();
    if(folder)for(const sku of source.skus){
      const dir=await createFolder(formatSkuCode(code,sku.number),folder.id);
      folders.set(sku.id,dir.id);
      for(const d of sku.designs)for(const f of d.files){
        if(!f.driveFileId||f.status!=="uploaded")throw Error("Finish source uploads first");
        const copy=await copyFile(f.driveFileId,f.fileName.replace(sku.code,formatSkuCode(code,sku.number)),dir.id);
        files.set(f.id,copy.id);
      }
    }
    await prisma.$transaction(async tx=>{
      const section=await tx.section.create({data:{code,name,tags:source.tags,categoryId:source.categoryId,
        driveFolderId:folder?.id,nextSkuNumber:source.nextSkuNumber}});
      for(const s of source.skus){
        const newCode=formatSkuCode(code,s.number);
        const sku=await tx.sku.create({data:{sectionId:section.id,number:s.number,code:newCode,displayName:newCode,
          inkTone:s.inkTone,driveFolderId:folders.get(s.id),status:s.status,notes:s.notes}});
        for(const d of s.designs){
          const design=await tx.skuDesign.create({data:{skuId:sku.id,number:d.number,inkTone:d.inkTone,originalName:d.originalName,person:d.person}});
          for(const f of d.files)await tx.skuFile.create({data:{skuId:sku.id,designId:design.id,driveFileId:files.get(f.id),
            role:f.role,fileName:f.fileName.replace(s.code,newCode),originalName:f.originalName,mimeType:f.mimeType,sizeBytes:f.sizeBytes,
            status:f.status,contentHash:f.contentHash}});
        }
      }
    },{timeout:30000});
  }catch(e){if(folder)await trashFile(folder.id).catch(()=>{});throw e;}
  return "copied";
}
