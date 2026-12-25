import "server-only";
import {z} from "zod";
import {prisma} from "../db";
import {requireDriveOwner} from "./connection";
import {DriveError,getFile,FOLDER_MIME,type DriveFile} from "./client";

const saved=z.object({
  id:z.string().regex(/^[\w-]{10,200}$/),
  name:z.string().min(1).max(255),
  renamed:z.boolean(),
  parents:z.array(z.string()).max(12),
});
export type Destination=z.infer<typeof saved>;
export type Destinations=Record<string,Destination>;
export function slotKey(area:string|null,feature:string){
  return JSON.stringify([area,feature]);
}

const prefKey=(root:string)=>"drive_destinations:"+root;
export async function readDestinations(root:string):Promise<Destinations>{
  const config=await prisma.setting.findUnique({where:{key:prefKey(root)}});
  return config?z.record(z.string(),saved).parse(JSON.parse(config.value)):{};
}
export async function saveDestinations(root:string,choices:Destinations){
  await requireDriveOwner();
  const key=prefKey(root),value=JSON.stringify(choices);
  await prisma.setting.upsert({where:{key},create:{key,value},update:{value}});
}

type Details=DriveFile&{shared?:boolean;ownedByMe?:boolean;capabilities?:{canAddChildren?:boolean;canRename?:boolean}};
export async function verifyPath(parent:string,id:string){
  const path:Details[]=[];
  let current=id;
  while(current!==parent){
    if(path.length>=13)throw new DriveError("Folder outside this area.",403);
    const f:Details=await getFile(current,"id,name,mimeType,parents,trashed,ownedByMe,shared,capabilities(canAddChildren,canRename)");
    if(f.id!==current||f.trashed!==false||f.mimeType!==FOLDER_MIME||f.parents?.length!==1||
      f.shared!==false||!f.ownedByMe||!f.capabilities?.canAddChildren)throw new DriveError("Choose a private folder in this area.",403);
    path.unshift(f);
    current=f.parents[0];
  }
  if(!path.length)throw new DriveError("Choose a subfolder.",400);
  return path;
}

export async function activePath(base:string,choice:Destination){
  const path=await verifyPath(base,choice.id);
  const parents=path.slice(0,-1).map(f=>f.id);
  if(JSON.stringify(parents)!==JSON.stringify(choice.parents))throw new DriveError("Folder moved. Review account settings.",409);
  return path;
}
