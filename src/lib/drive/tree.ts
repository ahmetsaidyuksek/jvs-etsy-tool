import "server-only";
import {readDestinations,slotKey,activePath,type Destinations} from "./destinations";
import { createHash } from "node:crypto";
import { getBusinessScope } from "../business-scope";
import { listWorkspaceShops } from "../etsy/shop-registry";
import { requireDriveOwner, storageRoot } from "./connection";
import { driveJson, DriveError, FOLDER_MIME, getFile, layoutChildren, type LayoutFolder } from "./client";
import { createOnce, locate, shopMarker, type ShopArea } from "./layout";

export type TreeNode = {
  name:string; shopId?:string; id?:string; previous?:string;
  feature?:string;areaName?:string;slot?:string;custom?:boolean;baseId?:string;path?:string;directParent?:string;
  status:"unchecked"|"ready"|"missing"|"rename"|"conflict";
  children:TreeNode[];
};
const node=(name:string,children:TreeNode[]=[],shopId?:string):TreeNode=>({name,children,shopId,status:"unchecked"});
export function blueprint(shops:ShopArea[],config:Destinations={}){
  function leaf(name:string,area:string|null):TreeNode{
    const slot=slotKey(area,name),choice=config[slot];
    const areaName=area?shops.find(shop=>shop.shopId===area)?.name:name==="Backups"?"Drive":"Shared Library";
    return {...node(choice?.name??name),feature:name,areaName,slot,custom:!!choice};
  }
  const features=(area:string|null)=>["Designs","Profiles","Mockups"].map(name=>leaf(name,area));
  return [
    node("Shops",shops.map(shop=>node(shop.name,features(shop.shopId),shop.shopId))),
    node("Shared Library",[...features(null),leaf("Catalog Images",null)]),
    leaf("Backups",null),
  ];
}

export async function workspaceAreas(){
  await requireDriveOwner();
  const {session}=await getBusinessScope();
  const shops=await listWorkspaceShops(session!,true);
  return shops.filter(s=>!s.archivedAt&&(s.source==="managed"||session!.legacyAccess))
    .map(s=>({shopId:s.id,name:s.name?.trim()||s.etsyShopId,etsyShopId:s.etsyShopId}))
    .sort((a,b)=>a.name.localeCompare(b.name)||a.shopId.localeCompare(b.shopId));
}

async function folderRoot(){
  const root=await storageRoot();
  if(!root?.rootFolderId)throw new DriveError("Drive not connected.");
  const folder=await getFile(root.rootFolderId,"id,mimeType,trashed");
  if(folder.trashed || folder.mimeType!==FOLDER_MIME)throw new DriveError("Check the Drive root folder.");
  return folder.id;
}

export async function pool<T>(rows:T[],work:(item:T)=>Promise<void>){
  let next=0;
  await Promise.all(Array.from({length:Math.min(rows.length,4)},async()=>{
    while(next<rows.length)await work(rows[next++]);
  }));
}

function flag(branch:TreeNode,status:"missing"|"conflict"){
  branch.status=branch.custom?"conflict":status;
  for(const child of branch.children)flag(child,status);
}

export async function inspectTree(){
  const areas=await workspaceAreas();
  const {workspaceId}=await getBusinessScope();
  const root=await folderRoot();
  const config=await readDestinations(root);
  const nodes=blueprint(areas,config);
  async function inspect(parent:string,entries:TreeNode[]){
    const folders=await layoutChildren(parent);
    const names=new Set<string>(),duplicates=new Set<string>();
    for(const item of entries){
      if(names.has(item.name))duplicates.add(item.name);
      names.add(item.name);
    }
    await pool(entries,async entry=>{
      if(entry.slot)entry.baseId=parent;
      const choice=entry.slot?config[entry.slot]:undefined;
      if(choice){
        try{
          const path=await activePath(parent,choice);
          entry.path=path.map(f=>f.name).join(" / ");
          entry.name=path.at(-1)!.name;
          entry.directParent=path.at(-1)!.parents![0];
          entry.id=choice.id;
          entry.status="ready";
        }catch{flag(entry,"conflict");}
        return;
      }
      const key=entry.shopId?{id:entry.shopId,marker:shopMarker(workspaceId,entry.shopId)}:undefined;
      const remote=locate(folders,entry.name,key);
      if(duplicates.has(entry.name)||remote==="conflict")return flag(entry,"conflict");
      if(!remote)return flag(entry,"missing");
      entry.id=remote.id;
      entry.status="ready";
      if(entry.shopId && remote.name!==entry.name){
        entry.status="rename";
        entry.previous=remote.name;
      }
      if(entry.children.length)await inspect(remote.id,entry.children);
    });
  }
  await inspect(root,nodes);
  const revision=createHash("sha256").update(JSON.stringify([workspaceId,root,nodes])).digest("hex");
  return {nodes,root,revision};
}

async function applyBranch(workspaceId:string,parent:string,entry:TreeNode){
  if(entry.status==="conflict"||entry.custom)return;
  const marker=entry.shopId?shopMarker(workspaceId,entry.shopId):undefined;
  let id=entry.id;
  if(!id)id=(await createOnce(parent,entry.name,marker)).id;
  else if(entry.status==="rename" && marker){
    await driveJson<LayoutFolder>("/files/"+encodeURIComponent(id),{supportsAllDrives:true,fields:"id,name"},{
      method:"PATCH",json:{name:entry.name,appProperties:{jvsShop:marker}},
    });
  }
  for(const child of entry.children)await applyBranch(workspaceId,id,child);
}

// Repairs never take folder IDs, names or target paths from the browser.
export async function repairTree(revision:string){
  const plan=await inspectTree();
  if(!revision||revision!==plan.revision)throw Error("stale");
  const {workspaceId}=await getBusinessScope();
  for(const node of plan.nodes)await applyBranch(workspaceId,plan.root,node);
  return inspectTree();
}

// Called only after an owner connects Drive for the first time or verifies
// a shop with Etsy. Existing documents are never moved during setup.
export async function initializeTree(etsyShopId?:string){
  await requireDriveOwner();
  if(!(await storageRoot())?.rootFolderId)return;
  const areas=await workspaceAreas();
  const {workspaceId}=await getBusinessScope();
  const root=await folderRoot();
  const config=await readDestinations(root);
  const nodes=blueprint(areas,config);
  const children=await layoutChildren(root);
  for(const entry of nodes){
    if(entry.custom)continue;
    if(etsyShopId && entry.name!=="Shops")continue;
    const existing=locate(children,entry.name);
    if(existing==="conflict")continue;
    const parent=existing??await createOnce(root,entry.name);
    if(!entry.children.length)continue;
    const contents=await layoutChildren(parent.id);
    await pool(entry.children,async branch=>{
      if(branch.custom)return;
      const shop=areas.find(s=>s.shopId===branch.shopId);
      if(etsyShopId && shop?.etsyShopId!==etsyShopId)return;
      if(shop && areas.some(s=>s.name===shop.name&&s.shopId!==shop.shopId))return;
      const marker=shop?shopMarker(workspaceId,shop.shopId):undefined;
      const match=locate(contents,branch.name,shop?{marker:marker!,id:shop.shopId}:undefined);
      if(match==="conflict")return;
      if(!match)return applyBranch(workspaceId,parent.id,branch);
      if(shop && match.name!==shop.name && match.appProperties?.jvsShop===marker){
        await applyBranch(workspaceId,parent.id,{...branch,id:match.id,status:"rename",children:[]});
      }
      if(!branch.children.length)return;
      const features=await layoutChildren(match.id);
      for(const feature of branch.children){
        if(!feature.custom&&!locate(features,feature.name))await createOnce(match.id,feature.name);
      }
    });
  }
}
