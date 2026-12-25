import "server-only";
import {createHash} from "node:crypto";
import {getBusinessScope} from "../business-scope";
import {DriveError,createFolder,layoutChildren,type LayoutFolder} from "./client";

export type ShopArea={shopId:string;name:string};
type Area="shops"|"shared"|ShopArea;
export function shopMarker(workspace:string,id:string){
  return createHash("sha256").update(JSON.stringify([workspace,id])).digest("hex");
}
export function locate(folders:LayoutFolder[],name:string,shop?:{marker:string;id:string}): LayoutFolder | "conflict" | null {
  const matches=folders.filter(f=>f.name===name || (shop && (f.appProperties?.jvsShop===shop.marker||f.name===shop.id)));
  if(matches.length>1)return "conflict";
  const folder=matches[0];
  if(!folder)return null;
  if(shop && folder.appProperties?.jvsShop!==shop.marker &&
      (folder.appProperties?.jvsShop || folder.name!==shop.id))return "conflict";
  return folder;
}

const pending=new Map<string,Promise<LayoutFolder>>();
export async function createOnce(parent:string,name:string,marker?:string,pathTag?:string){
  const {workspaceId,accountId}=await getBusinessScope();
  const key=JSON.stringify([workspaceId,accountId,parent,name,marker,pathTag]);
  const existing=pending.get(key);
  if(existing)return existing;
  const work=createFolder(name,parent,marker,pathTag).finally(()=>pending.delete(key));
  pending.set(key,work);
  return work;
}

export async function resolveArea(rootId:string,area:Area,create:boolean):Promise<string|null>{
  const {workspaceId,shopRecordId,delegated}=await getBusinessScope();
  if(delegated && (typeof area==="string"||shopRecordId!==area.shopId))throw new DriveError("Shop unavailable.",403);
  const top=area==="shared"?"Shared Library":"Shops";
  let base=locate(await layoutChildren(rootId),top);
  if(base==="conflict")throw new DriveError("Check duplicate folders in Google Drive.",409);
  if(!base && create)base=await createOnce(rootId,top);
  if(!base||typeof area==="string")return base?.id??null;
  const marker=shopMarker(workspaceId,area.shopId);
  const folder=locate(await layoutChildren(base.id),area.name,{marker,id:area.shopId});
  if(folder==="conflict")throw new DriveError("Check shop folder in Google Drive.",409);
  if(folder)return folder.id;
  return create?(await createOnce(base.id,area.name,marker)).id:null;
}
