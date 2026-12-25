import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import {parseRule,policyPrefix} from "./tag-rules";

// Folder grants include their descendants. Never imply that an individual
// file is private while its containing design or folder is shared.
export async function assertSeparateRule(tx:Prisma.TransactionClient,workspaceId:string,kind:string,id:string){
  if(!["Section","SkuDesign","SkuFile"].includes(kind))return;
  const where={workspaceId};
  const targets:{kind:string;resourceId:string}[]=[];
  if(kind==="Section" || kind==="SkuDesign"){
    const descendants=kind==="Section"?{sku:{workspaceId,sectionId:id}}:{designId:id};
    const files=await tx.skuFile.findMany({where:{...where,...descendants},select:{id:true}});
    for(const file of files)targets.push({kind:"SkuFile",resourceId:file.id});
    if(kind==="Section"){
      const designs=await tx.skuDesign.findMany({where:{workspaceId,sku:{workspaceId,sectionId:id}},select:{id:true}});
      for(const design of designs)targets.push({kind:"SkuDesign",resourceId:design.id});
    }
  }
  if(kind!=="Section"){
    const designId=kind==="SkuDesign"?id:(await tx.skuFile.findFirstOrThrow({where:{workspaceId,id},select:{designId:true}})).designId;
    const design=await tx.skuDesign.findFirstOrThrow({where:{workspaceId,id:designId,sku:{workspaceId}},select:{sku:{select:{sectionId:true}}}});
    targets.push({kind:"Section",resourceId:design.sku.sectionId});
    if(kind==="SkuFile")targets.push({kind:"SkuDesign",resourceId:designId});
  }
  if(!targets.length)return;
  const keys=new Set(targets.map(r=>r.kind+":"+r.resourceId));
  const grants=await tx.resourceGrant.findMany({where:{workspaceId,kind:{in:["Section","SkuDesign","SkuFile"]}},
    select:{kind:true,resourceId:true,target:true}});
  if(grants.some(r=>keys.has(r.kind+":"+r.resourceId) && (!r.target.startsWith(policyPrefix)||!["keep","private"].includes(parseRule(r.target)?.mode??""))))
    throw Error("hierarchy");
}
