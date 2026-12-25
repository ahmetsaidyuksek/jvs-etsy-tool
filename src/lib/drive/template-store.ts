import "server-only";
import {createHash} from "node:crypto";
import {prisma} from "../db";
import {getBusinessScope} from "../business-scope";
import {requireDriveOwner,storageRoot} from "./connection";
import {templateSchema,standard} from "./template";

const keyFor=(root:string)=>"drive_template_draft:"+root;
export async function templateDraft(root:string){
  await requireDriveOwner();
  const {workspaceId}=await getBusinessScope();
  const row=await prisma.setting.findUnique({where:{key:keyFor(root)}});
  const template=row?templateSchema.parse(JSON.parse(row.value)):standard;
  const revision=createHash("sha256").update(JSON.stringify([workspaceId,root,row?.value])).digest("hex");
  return {template,revision};
}

export async function saveDraft(input:unknown,revision:string){
  await requireDriveOwner();
  const root=(await storageRoot())?.rootFolderId;
  if(!root)throw Error("Drive unavailable");
  const before=await templateDraft(root);
  if(before.revision!==revision)throw Error("stale");
  const key=keyFor(root),value=JSON.stringify(templateSchema.parse(input));
  const row=await prisma.setting.findUnique({where:{key}});
  if(row){
    if(JSON.stringify(before.template)!==row.value)throw Error("stale");
    const result=await prisma.setting.updateMany({where:{key,value:row.value},data:{value}});
    if(result.count!==1)throw Error("stale");
  }else await prisma.setting.create({data:{key,value}});
  return templateDraft(root);
}
