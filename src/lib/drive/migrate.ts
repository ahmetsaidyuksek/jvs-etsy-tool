import "server-only";
import {createHash} from "node:crypto";
import {getBusinessScope} from "../business-scope";
import {requireDriveOwner,storageRoot} from "./connection";
import {FOLDER_MIME,getFile,listChildren,moveFile,DriveError,type DriveFile} from "./client";
import {createOnce} from "./layout";
import {migrationItems,type MigrationItem} from "./migration-items";
import {inspectTree,pool} from "./tree";

type Info=DriveFile&{ownedByMe?:boolean;shared?:boolean;capabilities?:{canMoveItemWithinDrive?:boolean;canAddChildren?:boolean}};
type Entry={id:string;name:string;from:string;to:string;parent:string;destination:string;subfolder?:string};
const size=24;
const fields="id,name,parents,mimeType,trashed,ownedByMe,shared,capabilities(canMoveItemWithinDrive,canAddChildren)";
const privateItem=(file:Info)=>file.ownedByMe===true && file.shared===false && file.trashed===false;
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");

function metadata(){
  const cache=new Map<string,Promise<Info>>();
  return (id:string)=>{
    if(!cache.has(id))cache.set(id,getFile(id,fields));
    return cache.get(id)!;
  };
}

export async function oldLocation(item:MigrationItem,root:string,destination:string,shopFolder:string|undefined,read:(id:string)=>Promise<Info>){
  const file=await read(item.id);
  if(file.parents?.length!==1||!privateItem(file)||!file.capabilities?.canMoveItemWithinDrive||
    item.folder!==(file.mimeType===FOLDER_MIME)||file.mimeType==="application/vnd.google-apps.shortcut")return null;
  const chain:Info[]=[];
  let id=file.parents[0];
  while(id!==root){
    if(id===destination)return "current";
    if(chain.length>=7)return null;
    const parent=await read(id);
    if(parent.mimeType!==FOLDER_MIME||parent.parents?.length!==1||!privateItem(parent))return null;
    chain.push(parent);
    id=parent.parents[0];
  }
  const top=chain.at(-1);
  if(top?.name==="Shops"&&(!shopFolder||chain.at(-2)?.id!==shopFolder))return null;
  if(top?.name==="Shared Library"&&item.shopId!==null)return null;
  const old=chain[0]?.name;
  const catalog=item.feature==="Catalog Images";
  const subfolder=catalog&&chain[1]?.name==="Catalog Images"?old:undefined;
  if(!(old===item.feature || (item.feature==="Mockups"&&old==="Blank Mockups") ||
       (item.feature==="Profiles"&&old==="_Profiles") || (item.feature==="Designs"&&!chain.length) || subfolder))return null;
  return {file,parent:file.parents[0],from:chain.reverse().map(f=>f.name).join(" / ")||"/",subfolder};
}

export async function planMoves(page:number){
  await requireDriveOwner();
  if(!Number.isSafeInteger(page)||page<0||page>100000)throw Error("invalid");
  const {workspaceId}=await getBusinessScope();
  const [{nodes,root,revision},inventory]=await Promise.all([inspectTree(),migrationItems(workspaceId)]);
  const slice=inventory.slice(page*size,(page+1)*size);
  const read=metadata();
  const entries:Entry[]=[];
  let skipped=0,current=0;
  const children=new Map<string,Promise<DriveFile[]>>();
  function contents(id:string){
    if(!children.has(id))children.set(id,listChildren(id,{fields:"id,name,mimeType"}));
    return children.get(id)!;
  }
  await pool(slice,async item=>{
    const area=item.shopId===null?nodes[1]:nodes[0].children.find(n=>n.shopId===item.shopId);
    const target=area?.children.find(branch=>branch.feature===item.feature);
    if(!area?.id||area.status!=="ready"||!target?.id){skipped++;return;}
    try{
      const old=await oldLocation(item,root,target.id,area.id,read);
      if(old==="current"){current++;return;}
      if(!old){skipped++;return;}
      let destination=target.id,subfolder=old.subfolder;
      const dest=await read(destination);
      if(!privateItem(dest)||!dest.capabilities?.canAddChildren||dest.parents?.[0]!==(target.directParent??area.id)){skipped++;return;}
      if(subfolder){
        const dirs=(await contents(destination)).filter(f=>f.name===subfolder);
        if(dirs.length){
          const folder=await read(dirs[0].id);
          if(dirs.length!==1||folder.mimeType!==FOLDER_MIME||!privateItem(folder)||!folder.capabilities?.canAddChildren){skipped++;return;}
          destination=folder.id;
          subfolder=undefined;
        }
      }
      if(!subfolder&&(await contents(destination)).some(f=>f.name===old.file.name)){skipped++;return;}
      const to=[item.shopId?"Shops":"",area.name,target.path??target.name,old.subfolder].filter(Boolean).join(" / ");
      entries.push({id:item.id,name:old.file.name,from:old.from,parent:old.parent,destination,subfolder,to});
    }catch(err){
      if(!(err instanceof DriveError && (err.status===403||err.status===404)))throw err;
      skipped++;
    }
  });
  const moves=entries.filter(item=>entries.filter(other=>item.to===other.to&&item.name===other.name).length===1)
    .sort((a,b)=>a.id.localeCompare(b.id));
  skipped+=entries.length-moves.length;
  return {moves,skipped,current,root,page,total:inventory.length,pages:Math.ceil(inventory.length/size),
    revision:hash([workspaceId,root,revision,page,moves,skipped,current])};
}

export async function applyMoves(page:number,revision:string){
  const plan=await planMoves(page);
  if(!revision||plan.revision!==revision||!plan.moves.length)throw Error("stale");
  let moved=0,failed=0;
  const created=new Map<string,string>();
  for(const item of plan.moves){
    try{
      if((await storageRoot())?.rootFolderId!==plan.root)throw Error("stale");
      const read=metadata();
      let destination=item.destination;
      if(item.subfolder){
        const key=JSON.stringify([destination,item.subfolder]);
        if(!created.has(key)){
          const children=await listChildren(destination,{fields:"id,name"});
          if(children.some(f=>f.name===item.subfolder))throw Error("stale");
          created.set(key,(await createOnce(destination,item.subfolder)).id);
        }
        destination=created.get(key)!;
      }
      const [target,source,children]=await Promise.all([read(destination),read(item.id),listChildren(destination,{fields:"id,name"})]);
      if(!privateItem(target)||!target.capabilities?.canAddChildren||!privateItem(source)||!source.capabilities?.canMoveItemWithinDrive||
        source.parents?.length!==1||source.parents[0]!==item.parent||source.name!==item.name||
        children.some(f=>f.name===item.name))throw Error("stale");
      await moveFile(item.id,destination,item.parent);
      const result=await getFile(item.id,"id,parents");
      if(result.parents?.[0]!==destination)throw Error("unverified");
      moved++;
    }catch{failed++;}
  }
  return {moved,failed};
}
