"use client";
import {useState,useTransition} from "react";
import {useLocale} from "@/lib/i18n/client";
import {treeText} from "@/lib/i18n/dictionaries/drive-tree";
import {folderText} from "@/lib/i18n/dictionaries/folder-editor";
import {DrivePicker} from "@/components/drive/drive-picker";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Dialog,DialogContent,DialogDescription,DialogTitle,DialogFooter,DialogHeader} from "@/components/ui/dialog";
import type {TreeNode} from "@/lib/drive/tree";
import {updateFolder} from "./folder-action";

export type FolderPlan={nodes:TreeNode[];revision:string};
export function FolderEdit({node,revision,close,save}:{node:TreeNode;revision:string;close:()=>void;save:(plan:FolderPlan)=>void}){
  const locale=useLocale(),d=folderText[locale],tree=treeText[locale];
  const [pending,start]=useTransition();
  const [name,setName]=useState(node.name);
  const [pick,setPick]=useState<{name:string;id:string}|null>(null);
  const [reset,setReset]=useState(false);
  const [error,setError]=useState("");
  const mode=reset?"reset":pick?"choose":"rename";
  function apply(){
    start(async()=>{
      try{
        const result=await updateFolder({slot:node.slot,revision,mode,value:reset?"":pick?.id??name.trim()});
        if(result.ok)save(result.plan);
        else setError(result.stale?tree.stale:d.invalid);
      }catch{setError(tree.failed)}
    });
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!pending)close()}}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{d.edit} · {node.feature}</DialogTitle>
        <DialogDescription>{node.areaName} / {node.path??node.name}</DialogDescription>
      </DialogHeader>
      {node.id&&<label className="space-y-2 text-sm font-medium">
        <span>{d.name}</span>
        <Input maxLength={120} disabled={pending} value={name} onChange={e=>{setReset(false);setPick(null);setName(e.target.value);setError("")}}/>
      </label>}
      <p className="text-sm text-muted-foreground">{d.help}</p>
      <div className="flex flex-wrap gap-2">
        <DrivePicker mode="folder" parentFolderId={node.baseId} label={d.choose} disabled={pending}
          onPicked={items=>{if(items[0]){setPick({id:items[0].id,name:items[0].name||items[0].id});setReset(false);setError("")}}}/>
        {node.custom&&<Button disabled={pending} variant="outline" onClick={()=>{setReset(true);setPick(null);setError("")}}>{d.reset}</Button>}
      </div>
      {(reset||pick)&&<p className="rounded-lg bg-muted p-3 text-sm break-words">{reset?d.resetHint:pick?.name}</p>}
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={close}>{tree.cancel}</Button>
        <Button busy={pending} disabled={pending||(mode==="rename"&&(!node.id||!name.trim()||node.name===name.trim()))} onClick={apply}>
          {mode==="rename"?d.rename:d.save}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
