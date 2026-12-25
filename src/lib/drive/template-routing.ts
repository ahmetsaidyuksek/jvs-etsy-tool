import "server-only";
import {createHash} from "node:crypto";
import {prisma} from "../db";
import {getBusinessScope} from "../business-scope";
import {DriveError,layoutChildren,type LayoutFolder} from "./client";
import {storageRoot,requireDriveOwner} from "./connection";
import {verifyPath,activePath,readDestinations,slotKey} from "./destinations";
import {createOnce,locate,shopMarker,type ShopArea} from "./layout";
import {activeTemplate} from "./template-store";
import {renderPath,type Template,type Values} from "./template";

type Resource = {
  file_type:"Designs"|"Profiles"|"Mockups";
  section?:string;
  sectionFolderId?:string|null;
  categoryId?:string|null;
  modelId?:string|null;
  garmentType?:string|null;
  leaf?:{id:string;name:string};
};
const conflict=()=>new DriveError("Check duplicate, moved or shared Drive folders before uploading.",409);
const norm=(v:string)=>v.trim().normalize("NFC").toLowerCase();
function unique(rows:LayoutFolder[],name:string){
  const matches=rows.filter(row=>norm(row.name)===norm(name));
  if(matches.length>1||matches.length===1&&matches[0].name!==name)throw conflict();
  return matches[0] as LayoutFolder|undefined;
}

// Activation checks the owner-visible names and the stable top level without
// creating any directories. Resource-dependent levels are checked on first use.
export async function checkTemplate(root:string,template:Template){
  await requireDriveOwner();
  const {workspaceAreas}=await import("./tree");
  const {workspaceId}=await getBusinessScope();
  const areas=await workspaceAreas();
  const base=unique(await layoutChildren(root),"Shops");
  if(base)await verifyPath(root,base.id);
  const folders=base?await layoutChildren(base.id):[];
  const names=new Set<string>();
  for(const shop of areas){
    const name=norm(shop.name);
    if(names.has(name))throw conflict();
    names.add(name);
    for(const file_type of ["Designs","Profiles","Mockups"]){
      const path=renderPath(template,{shop_name:shop.name,file_type});
      if(path.invalid)throw conflict();
      const first=path.groups[0];
      if(first.fields.length===1&&first.fields[0]==="shop_name"){
        if(locate(folders,shop.name,{id:shop.shopId,marker:shopMarker(workspaceId,shop.shopId)})==="conflict")throw conflict();
      }else{
        const row=unique(folders,first.name);
        if(row&&!row.appProperties?.jvsPath)throw conflict();
      }
    }
  }
}

async function metadata(shop:ShopArea,input:Resource,template:Template):Promise<Values>{
  const values:Values={shop_name:shop.name,file_type:input.file_type,section:input.section,product_type:input.garmentType};
  if(!template.some(v=>v.field==="category"||v.field==="product_type"))return values;
  if(input.modelId){
    const model=await prisma.catalogModel.findUnique({where:{id:input.modelId},
      select:{kind:true,subcategory:{select:{name:true,category:{select:{name:true}}}},brand:{select:{category:{select:{name:true}}}}}});
    values.product_type=model?.kind.trim()||model?.subcategory?.name||input.garmentType;
    values.category=model?.subcategory?.category.name||model?.brand.category.name;
  }
  if(input.categoryId){
    const category=await prisma.catalogCategory.findUnique({where:{id:input.categoryId},select:{name:true}});
    if(category)values.category=category.name;
  }
  return values;
}

async function checked(parent:string,name:string,marker?:string,tag?:string){
  const rows=await layoutChildren(parent);
  let found=unique(rows,name);
  if(found && (found.appProperties?.jvsPath!==tag || found.appProperties?.jvsShop!==marker))throw conflict();
  if(!found){
    const created=await createOnce(parent,name,marker,tag);
    found=unique(await layoutChildren(parent),name);
    if(!found||found.id!==created.id||found.appProperties?.jvsPath!==tag||found.appProperties?.jvsShop!==marker)throw conflict();
  }
  const path=await verifyPath(parent,found.id);
  if(path.length!==1||path[0].name!==name)throw conflict();
  return found.id;
}

// A shared prefix may group shops by category, but a file destination always
// includes a server-resolved shop. Reject namesakes without the expected tag.
export async function templateParent(input:Resource){
  const {workspaceId,shopRecordId,shop,delegated}=await getBusinessScope();
  if(!shopRecordId){
    if(delegated)throw new DriveError("Shop unavailable.",403);
    return null;
  }
  if(!shop||shop.id!==shopRecordId)throw new DriveError("Shop unavailable.",403);
  const root=(await storageRoot())?.rootFolderId;
  if(!root)return null;
  const template=await activeTemplate(root);
  if(!template)return null;
  const area={shopId:shopRecordId,name:shop.name?.trim()||shop.etsyShopId};
  const values=await metadata(area,input,template);
  const {invalid,groups}=renderPath(template,values);
  if(invalid)throw conflict();
  let parent=await checked(root,"Shops");
  let scoped=false,standardShop=false,standardFeature=false;
  for(const [index,group] of groups.entries()){
    const {fields,name}=group;
    const single=fields.length===1?fields[0]:null;
    if(index===0 && single==="shop_name"){
      const marker=shopMarker(workspaceId,shopRecordId);
      const match=locate(await layoutChildren(parent),name,{id:shopRecordId,marker});
      if(match==="conflict"||match&&match.name!==name)throw conflict();
      parent=await checked(parent,name,marker);
      standardShop=scoped=true;
    }else if(index===1 && standardShop && single==="file_type"){
      standardFeature=true;
      const choice=(await readDestinations(root))[slotKey(shopRecordId,name)];
      parent=choice?(await activePath(parent,choice)).at(-1)!.id:await checked(parent,name);
    }else if(index===2 && standardFeature && single==="section" && input.sectionFolderId &&
      unique(await layoutChildren(parent),name)?.id===input.sectionFolderId){
      await verifyPath(parent,input.sectionFolderId);
      parent=input.sectionFolderId;
    }else{
      if(fields.includes("shop_name"))scoped=true;
      const tag=createHash("sha256").update(JSON.stringify([workspaceId,scoped?shopRecordId:null,
        fields.map(f=>[f,values[f]])])).digest("hex");
      parent=await checked(parent,name,undefined,tag);
    }
  }
  if(!scoped)throw conflict();
  if(input.leaf){
    const {id,name}=input.leaf;
    const tag=createHash("sha256").update(JSON.stringify([workspaceId,shopRecordId,input.file_type,id])).digest("hex");
    parent=await checked(parent,name,undefined,tag);
  }
  await delegated?.recheck();
  return parent;
}
