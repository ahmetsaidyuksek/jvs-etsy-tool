"use client";
import {useState,useTransition} from "react";
import {FolderEdit,type FolderPlan} from "./folder-edit";
import {folderText} from "@/lib/i18n/dictionaries/folder-editor";
import {Pencil, ChevronRight, ExternalLink, Folder, FolderCheck, RefreshCw} from "lucide-react";
import {Button} from "@/components/ui/button";
import {useT,useLocale} from "@/lib/i18n/client";
import {treeText} from "@/lib/i18n/dictionaries/drive-tree";
import type {TreeNode} from "@/lib/drive/tree";
import {checkTreeAction} from "./actions";

function flatten(nodes:TreeNode[]):TreeNode[]{
  return nodes.flatMap(n=>[n,...flatten(n.children)]);
}

function Branch({node,level=0,edit}:{node:TreeNode;level?:number;edit:(slot:string)=>void}){
  const locale=useLocale(),d=treeText[locale],labels=folderText[locale];
  const [expanded,setExpanded]=useState(level===0);
  const children=flatten(node.children);
  const missing=children.filter(c=>c.status==="missing").length;
  const conflict=children.some(c=>c.status==="conflict");
  const status=node.status;
  const ready=status==="ready"&&!missing&&!conflict;
  const label=status==="rename"?d.renamed:conflict?d.conflict:missing?missing+" · "+d.missing:d[status];
  return <li>
    <div className="flex min-h-10 items-center gap-2 py-1 text-sm">
      <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left enabled:hover:text-primary"
        aria-expanded={node.children.length?expanded:undefined} disabled={!node.children.length} onClick={()=>setExpanded(!expanded)}>
        {node.children.length?<ChevronRight className={"size-4 shrink-0 "+(expanded?"rotate-90":"")}/>:<span className="w-4 shrink-0"/>}
        <Folder className="size-4 shrink-0 text-primary"/><span className="break-all">{node.path??node.name}{node.custom&&<span className="block text-xs text-muted-foreground">{node.feature}</span>}</span>
      </button>
      {status!=="unchecked"&&<span className={"max-w-32 text-right text-xs "+(ready?"text-emerald-700 dark:text-emerald-400":"text-amber-700 dark:text-amber-400")}>{label}</span>}
      {node.slot&&<button type="button" aria-label={labels.edit+" · "+node.areaName+" / "+node.feature}
        title={labels.edit} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-primary" onClick={()=>edit(node.slot!)}>
        <Pencil className="size-3.5"/>
      </button>}
      {node.id&&<a className="p-1 text-muted-foreground hover:text-primary" href={"https://drive.google.com/drive/folders/"+encodeURIComponent(node.id)}
        target="_blank" rel="noreferrer" aria-label={d.open+" · "+node.name}><ExternalLink className="size-3.5"/></a>}
    </div>
    {expanded&&!!node.children.length&&<ul className="ml-2 border-l pl-1.5 sm:pl-4">{node.children.map((child,i)=><Branch key={i} node={child} edit={edit} level={level+1}/>)}</ul>}
  </li>;
}

export function DriveFolders({initial}:{initial:TreeNode[]}){
  const t=useT(),d=treeText[useLocale()];
  const labels=folderText[useLocale()];
  const [plan,setPlan]=useState<FolderPlan|null>(null);
  const [editing,setEditing]=useState<TreeNode|null>(null);
  const [confirm,setConfirm]=useState(false),[message,setMessage]=useState("");
  const [pending,start]=useTransition();
  const nodes=plan?.nodes??initial;
  const all=flatten(nodes);
  const missing=all.filter(n=>n.status==="missing").length;
  const rename=all.filter(n=>n.status==="rename").length;
  const conflicts=all.some(n=>n.status==="conflict");
  function run(apply=false,slot?:string){
    if(pending)return;
    setConfirm(false);
    setMessage("");
    start(async()=>{
      try{
        const result=await checkTreeAction(apply?plan?.revision:undefined);
        if(result.ok){
          setPlan(result.plan);
          if(apply)setMessage(d.changed);
          if(slot){
            const item=flatten(result.plan.nodes).find(n=>n.slot===slot);
            if(item?.baseId)setEditing(item);else setMessage(labels.needParent);
          }
        }else{
          setPlan(null);
          setMessage(result.stale?d.stale:d.failed);
        }
      }catch{setPlan(null);setMessage(d.failed)}
    });
  }
  return <section className="space-y-3 rounded-xl border bg-card p-3 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{t("droots.title")}</h2>
      <Button variant="outline" size="sm" disabled={pending} onClick={()=>run()}><RefreshCw className={pending?"animate-spin":""}/>{pending?d.pending:d.check}</Button>
    </div>
    <p className="text-xs text-muted-foreground">{labels.note}</p>
    <ul className="max-h-96 divide-y overflow-auto">{nodes.map(n=><Branch key={n.name} node={n} edit={slot=>run(false,slot)}/>)}</ul>
    {editing&&plan&&<FolderEdit node={editing} revision={plan.revision} close={()=>setEditing(null)}
      save={updated=>{setEditing(null);setPlan(updated);setMessage(d.changed)}}/>}
    {conflicts&&<p className="text-sm text-amber-700">{d.issues}</p>}
    {message&&<p role="status" className="text-sm">{message}</p>}
    {!!plan && !!(missing+rename) && !pending && <div className="space-y-2 rounded-lg bg-muted/50 p-3 text-sm">
      <p>{d.missing} · {missing} &nbsp; {d.renamed} · {rename}</p>
      {confirm?<><p>{d.confirm}</p><div className="flex gap-2">
        <Button variant="outline" onClick={()=>setConfirm(false)}>{d.cancel}</Button>
        <Button onClick={()=>run(true)}>{d.apply}</Button>
      </div></>:<Button size="sm" onClick={()=>setConfirm(true)}><FolderCheck/>{rename?(missing?d.both:d.rename):d.fix}</Button>}
    </div>}
  </section>;
}
