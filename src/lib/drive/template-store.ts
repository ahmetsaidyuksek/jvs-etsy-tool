import "server-only";
import {createHash} from "node:crypto";
import {z} from "zod";
import {prisma} from "../db";
import {getBusinessScope} from "../business-scope";
import {requireDriveOwner,storageRoot} from "./connection";
import {templateSchema,standard,type Template} from "./template";

const keyFor=(root:string)=>"drive_template_draft:"+root;
const format=z.strictObject({template:templateSchema,active:templateSchema});
async function state(root:string){
  const {workspaceId}=await getBusinessScope();
  const row=await prisma.setting.findUnique({where:{key:keyFor(root)}});
  const raw=row?.value;
  const value=raw?JSON.parse(raw):standard;
  // Drafts saved by the first editor release were a plain array.
  const data=format.parse(Array.isArray(value)?{template:value,active:standard}:value);
  const revision=createHash("sha256").update(JSON.stringify([workspaceId,root,raw])).digest("hex");
  return {raw,data:{...data,revision}};
}
export async function templateDraft(root:string){
  await requireDriveOwner();
  return (await state(root)).data;
}
export async function activeTemplate(root:string):Promise<Template|null>{
  const {data}=await state(root);
  return JSON.stringify(data.active)===JSON.stringify(standard)?null:data.active;
}

export async function saveDraft(input:unknown,revision:string,apply=false){
  await requireDriveOwner();
  const root=(await storageRoot())?.rootFolderId;
  if(!root)throw Error("Drive unavailable");
  const {data,raw}=await state(root);
  if(data.revision!==revision)throw Error("stale");
  const template=templateSchema.parse(input);
  if(apply && JSON.stringify(template)!==JSON.stringify(standard)){
    const {checkTemplate}=await import("./template-routing");
    await checkTemplate(root,template);
  }
  if((await storageRoot())?.rootFolderId!==root)throw Error("stale");
  const key=keyFor(root),value=JSON.stringify({template,active:apply?template:data.active});
  if(raw!==undefined){
    const result=await prisma.setting.updateMany({where:{key,value:raw},data:{value}});
    if(result.count!==1)throw Error("stale");
  }else await prisma.setting.create({data:{key,value}});
  return templateDraft(root);
}
