import "server-only";
import {platformPrisma as db} from "./db";
import type {AuthSession} from "./auth/store";
import {getBusinessScope,readAssigned,withAssigned} from "./business-scope";
import {shopGrants} from "./resource-scope";
import {downloadFile} from "./drive";

async function files(shop:string,record?:string){
  const scope=await getBusinessScope();
  if(scope.shopRecordId!==shop || !shop)throw Error("Missing shop");
  const {workspaceId,delegated}=scope;
  if(delegated && (!delegated.keys.includes("resources.use")||!delegated.keys.includes("designs.view")))return [];
  const grants=record?await shopGrants(db,workspaceId,shop):scope.grants;
  const ids=grants?.SkuFile??[],designs=grants?.SkuDesign??[];
  if(!ids.length&&!designs.length)return [];
  const rows=await db.skuFile.findMany({
    where:{workspaceId,id:record,status:"uploaded",driveFileId:{not:null},
      OR:[{id:{in:ids}},{designId:{in:designs}}],
      sku:{workspaceId,section:{workspaceId,homeShopId:{not:shop}}},design:{workspaceId}},
    orderBy:{fileName:"asc"},
    select:{id:true,fileName:true,driveFileId:true,skuId:true,design:{select:{skuId:true}}},
  });
  return rows.filter(row=>row.skuId===row.design.skuId);
}
export async function taggedFiles(session:AuthSession,shop:string,shared:boolean){
  const read=async()=>(await files(shop)).map(({id,fileName})=>({id,fileName}));
  return shared?readAssigned(session,shop,"designs.view",read):read();
}
export async function taggedDownload(session:AuthSession,shop:string,record:string,shared:boolean,download=downloadFile){
  if(!record||record.length>160)throw Error("Missing file");
  const read=async()=>{
    const {delegated}=await getBusinessScope();
    const [row]=await files(shop,record);
    if(!row?.driveFileId)throw Error("Unavailable");
    await delegated?.recheck();
    const {body}=await download(row.driveFileId,100*1024*1024);
    await delegated?.recheck();
    if((await files(shop,record))[0]?.driveFileId!==row.driveFileId)throw Error("Access changed");
    return {body,fileName:row.fileName};
  };
  return shared?withAssigned(session,shop,"designs.download",read):read();
}
