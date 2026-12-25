import "server-only";
import { z } from "zod";
import { layoutChildren, renameFile } from "./client";
import { requireDriveOwner } from "./connection";
import { inspectTree,type TreeNode } from "./tree";
import {readDestinations, saveDestinations,verifyPath} from "./destinations";

const value=z.string().trim().min(1).max(120).refine(v=>!/[\\/\x00-\x1f]/.test(v)&&!/^\.{1,2}$/.test(v));
const change=z.strictObject({
  revision:z.string().length(64),slot:z.string().min(1).max(260),
  mode:z.enum(["rename","choose","reset"]),value:z.string().max(255),
});

function flatten(nodes:TreeNode[]):TreeNode[]{
  return nodes.flatMap(n=>[n,...flatten(n.children)]);
}

export async function editDestination(input:unknown){
  await requireDriveOwner();
  const op=change.parse(input);
  const {nodes,revision,root}=await inspectTree();
  if(revision!==op.revision)throw Error("stale");
  const all=flatten(nodes);
  const entry=all.find(n=>n.slot===op.slot);
  if(!entry?.slot||!entry.feature||!entry.baseId)throw Error("invalid");
  const config=await readDestinations(root);
  const previous=config[op.slot];
  const base=entry.baseId;
  const siblings=all.filter(n=>n!==entry&&n.baseId===base);
  const reserved=new Set(siblings.flatMap(n=>[n.name,n.feature]).filter(Boolean));
  if(entry.feature==="Backups"){reserved.add("Shops");reserved.add("Shared Library");}
  const reset=op.mode==="reset";
  const target=op.mode==="choose"?op.value:entry.id;
  if(reset&&!previous)throw Error("stale");
  if(reset&&(!previous.renamed||!target)){
    delete config[op.slot];
  }else{
    if(!target)throw Error("invalid");
    const path=await verifyPath(base,target);
    const folder=path.at(-1)!;
    const parents=path.slice(0,-1).map(p=>p.id);
    const otherIds=new Set(all.filter(n=>n!==entry&&n.id).map(n=>n.id));
    if(path.some(p=>otherIds.has(p.id))||reserved.has(path[0].name)||
       siblings.some(n=>n.slot&&config[n.slot]?.parents.includes(target))||
       (op.mode==="choose"&&path.length>1&&(path[0].id===entry.id||path[0].name===entry.feature)))throw Error("conflict");
    if(op.mode==="choose"){
      if(target===entry.id)throw Error("conflict");
      config[op.slot]={id:target,name:folder.name,renamed:false,parents};
    }else{
      const name=reset?entry.feature:value.parse(op.value);
      const parent=folder.parents![0];
      if((path.length===1&&reserved.has(name))||!folder.capabilities?.canRename||
        (await layoutChildren(parent)).some(f=>f.id!==folder.id&&f.name===name))throw Error("conflict");
      if(folder.name!==name)await renameFile(folder.id,name);
      if(reset||(!parents.length&&name===entry.feature))delete config[op.slot];
      else config[op.slot]={id:folder.id,name,renamed:previous?.renamed??true,parents};
    }
  }
  await saveDestinations(root,config);
  return inspectTree();
}
