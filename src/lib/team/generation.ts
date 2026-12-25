import "server-only";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {getBusinessScope} from "@/lib/business-scope";
import type {AuthSession} from "@/lib/auth/store";
import {prisma} from "@/lib/db";
import {listingImageThumbUrl} from "@/lib/listing-types";
import {listingCreateData} from "@/lib/repositories/listings";
import {createDrafts} from "@/lib/mockup/create-drafts";
import {getRenderPlan} from "@/lib/mockup/generate";
import {composeListingImages,generatedFileName,listingBudget,planRenders} from "@/lib/mockups/plan";
import {availableProfiles} from "@/lib/profiles/availability";
import {downloadFile,ensureFolderPath,trashFile,uploadServerFile} from "@/lib/drive/client";
import {ensureDesignsFolder} from "@/lib/drive/feature-folders";
import {assignments} from "./access";
import {withAssigned,readAssigned} from "./delegate";

const request=z.strictObject({skuId:z.string().min(1).max(64),profileId:z.string().min(1).max(64),cover:z.boolean()});

export async function generationOptions(session:AuthSession,id:string){
  return readAssigned(session,id,"profiles.generate",async()=>{
    const [skus,profiles]=await Promise.all([
      prisma.sku.findMany({where:{status:"ready",section:{isActive:true}},select:{id:true,code:true},orderBy:{code:"asc"}}),
      prisma.listingProfile.findMany({where:{isActive:true},select:{id:true,name:true},orderBy:{name:"asc"}}),
    ]);
    const allowed=await availableProfiles(profiles.map(p=>p.id));
    return {skus,profiles:profiles.filter(p=>allowed.has(p.id)).map(({id,name})=>({id,name}))};
  });
}

const storage={downloadFile,ensureDesignsFolder,ensureFolderPath,uploadServerFile,trashFile};
async function prepareCover(skuId:string,profileId:string,drive:typeof storage){
  const plan=await getRenderPlan({skuId,profileId});
  const {jobs}=planRenders(plan.designs,plan.mockups,plan.profile.colors);
  const primary=new Set(plan.mockups.filter(m=>m.isPrimary).map(m=>m.id));
  const job=jobs.find(item=>primary.has(item.mockupId))??jobs[0];
  const template=plan.mockups.find(m=>m.id===job?.mockupId);
  if(!template||!job||plan.listing||listingBudget(plan.fixedPhotos.length,1).over)throw Error("Incompatible composition");
  const {renderAssignedCover}=await import("./render");
  const scope=await getBusinessScope();
  const {recheck}=scope.delegated!;
  const data=await renderAssignedCover(template,job,plan.badges,async source=>{
    await recheck();
    return (await drive.downloadFile(source,32*1024*1024)).body;
  });
  const media=await prisma.profileMedia.findMany({where:{profileId,status:"uploaded",driveFileId:{not:null}},select:{id:true,driveFileId:true}});
  const byId=new Map(media.map(m=>[m.id,m.driveFileId]));
  const fixed=plan.fixedPhotos.map(m=>m.driveFileId??byId.get(m.id)).filter((v):v is string=>!!v);
  const sku=await prisma.sku.findUniqueOrThrow({where:{id:skuId},select:{section:{select:{name:true}}}});
  await recheck();
  // A linked design can come from a different shop. Generated media belongs
  // to the selected shop and must never be written into the source folder.
  const root=await drive.ensureDesignsFolder();
  const section=await drive.ensureFolderPath(root,sku.section.name);
  const folder=await drive.ensureFolderPath(section.id,plan.sku.code);
  const fileName=generatedFileName(plan.sku.code,job.designNumber,job.colorValue,job.viewLabel,new Set());
  await recheck();
  const {id:driveFileId}=await drive.uploadServerFile({name:fileName,parentId:folder.id,mimeType:"image/jpeg",data});
  return {driveFileId,fileName,sizeBytes:data.byteLength,job,fixed,position:plan.profile.fixedPhotosPosition,
    video:plan.video?byId.get(plan.video.id)??null:null};
}

// A generation can create one new local draft. It can never replace existing
// listing media, change prices supplied by the profile or send a draft to Etsy.
export async function generateAssigned(session:AuthSession,id:string,input:unknown,drive=storage){
  const {skuId,profileId,cover}=request.parse(input);
  return withAssigned(session,id,"profiles.generate",async access=>{
    if(cover&&!access.keys.includes("mockups.view"))throw Error("Template access required");
    const scope=await getBusinessScope();
    await prisma.sku.findFirstOrThrow({where:{id:skuId,status:"ready",section:{isActive:true}},select:{id:true}});
    const result=await createDrafts({skuIds:[skuId],profileIds:[profileId]},async draft=>{
      const data=await listingCreateData(draft);
      const image=cover?await prepareCover(skuId,profileId,drive):null;
      try{
        await scope.delegated!.recheck();
        return await prisma.$transaction(async tx=>{
          const [fresh]=await assignments(tx,session,id);
          if(fresh?.workspaceId!==access.workspaceId||!fresh.keys.includes("profiles.generate")||
            fresh.keys.join()!==access.keys.join())throw Error("Access changed");
          await tx.sku.findFirstOrThrow({where:{id:skuId,status:"ready",section:{isActive:true}},select:{id:true}});
          await tx.listingProfile.findFirstOrThrow({where:{id:profileId,isActive:true},select:{id:true}});
          if(image){
            const {job,driveFileId,fileName,sizeBytes,fixed,position,video}=image;
            await tx.profileMockupLink.findFirstOrThrow({where:{profileId,libraryMockupId:job.mockupId},select:{id:true}});
            const images=composeListingImages([driveFileId],fixed,position);
            data.images={create:images.map(({item,kind},i)=>{
              const imgId=randomUUID();
              return {id:imgId,url:listingImageThumbUrl(imgId),rank:i+1,source:kind,driveFileId:item,colorValue:kind==="mockup"?job.colorValue:null};
            })};
            data.videoDriveFileId=video;
            await tx.generatedMockup.create({data:{skuId,profileId,runId:randomUUID(),designId:job.designId,
              designNumber:job.designNumber,blankMockupId:job.mockupId,driveFileId,fileName,sizeBytes,selected:true,rank:1,status:"uploaded"}});
          }
          return tx.listing.create({data,select:{id:true}});
        },{timeout:15000});
      }catch(error){
        if(image)await drive.trashFile(image.driveFileId).catch(()=>{});
        throw error;
      }
    });
    if(result.skippedExisting)return "duplicate" as const;
    if(result.created!==1)throw Error("Could not generate draft");
    return "created" as const;
  });
}
