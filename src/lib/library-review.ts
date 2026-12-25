import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { FOLDER_MIME, getFile } from "@/lib/drive/client";

const row=z.object({kind:z.enum(["Section","ListingProfile","LibraryMockup"]),id:z.string().min(1).max(160)});
export const reviewRequest=z.object({items:z.array(row).min(1).max(30),offset:z.number().int().nonnegative().max(1000000)});
export type ReviewItem=z.infer<typeof row>;
type Reference={id:string;folder:boolean};
export async function reviewReferences(tx:Prisma.TransactionClient,workspaceId:string,items:ReviewItem[]){
  const matching=(kind:ReviewItem["kind"])=>({workspaceId,homeShopId:"",id:{in:items.filter(r=>r.kind===kind).map(r=>r.id)}});
  const folder={driveFolderId:true},file={driveFileId:true};
  const section=matching("Section"),profile=matching("ListingProfile");
  const [sections,skus,designs,profiles,media,blanks,templates]=await Promise.all([
    tx.section.findMany({where:section,select:folder}),
    tx.sku.findMany({where:{workspaceId,section},select:folder}),
    tx.skuFile.findMany({where:{workspaceId,sku:{workspaceId,section}},select:file}),
    tx.listingProfile.findMany({where:profile,select:folder}),
    tx.profileMedia.findMany({where:{workspaceId,profile},select:file}),
    tx.blankMockup.findMany({where:{workspaceId,profile},select:file}),
    tx.libraryMockup.findMany({where:matching("LibraryMockup"),select:file}),
  ]);
  const files=new Set([...designs,...media,...blanks,...templates].map(f=>f.driveFileId));
  const folders=new Set([...sections,...skus,...profiles].map(f=>f.driveFolderId));
  const refs:Reference[]=[];
  for(const id of folders)if(id)refs.push({id,folder:true});
  for(const id of files)if(id)refs.push({id,folder:false});
  return refs.sort((a,b)=>a.id.localeCompare(b.id));
}

// Only inspect metadata from saved references. Raw Drive identifiers never go to the browser.
export async function checkReferences(refs:Reference[],offset:number,read=getFile){
  const batch=refs.slice(offset,offset+20);
  let ok=0;
  for(let i=0;i<batch.length;i+=4){
    const checked=await Promise.all(batch.slice(i,i+4).map(async ref=>{
      try{
        const f=await read(ref.id,"id,mimeType,trashed");
        return f.id===ref.id && !f.trashed && !!f.mimeType && (f.mimeType===FOLDER_MIME)===ref.folder;
      }catch{return false;}
    }));
    ok+=checked.filter(Boolean).length;
  }
  return {ok,checked:batch.length,total:refs.length};
}
