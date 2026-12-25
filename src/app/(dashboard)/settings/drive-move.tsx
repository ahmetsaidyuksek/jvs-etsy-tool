"use client";
import {useState,useTransition} from "react";
import {ArrowRight,FolderInput} from "lucide-react";
import {Button} from "@/components/ui/button";
import {useLocale} from "@/lib/i18n/client";
import {moveText} from "@/lib/i18n/dictionaries/drive-move";
import {previewMoves,confirmMoves} from "./move-actions";

export function DriveMove(){
  const d=moveText[useLocale()];
  const [pending,start]=useTransition();
  const [confirm,setConfirm]=useState(false);
  const [plan,setPlan]=useState<Awaited<ReturnType<typeof previewMoves>>>(null);
  const [note,setNote]=useState("");
  const [done,setDone]=useState(false);
  function scan(page:number){
    setConfirm(false);
    setNote("");
    start(async()=>{
      const value=await previewMoves(page).catch(()=>null);
      setPlan(value);
      setDone(false);
      if(!value)setNote(d.error);
    });
  }
  function move(){
    if(!plan||!confirm)return;
    setConfirm(false);
    start(async()=>{
      const result=await confirmMoves(plan.page,plan.revision).catch(()=>null);
      setDone(true);
      setNote(result?.ok?d.moved+" · "+result.moved+" / "+plan.items.length+(result.failed?" · "+d.failed+" "+result.failed+". "+d.again:""):
        result?.stale?d.stale:d.error);
    });
  }
  return <section className="space-y-3 rounded-xl border bg-card p-3 text-sm sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-semibold">{d.title}</h2>
      <Button size="sm" variant="outline" disabled={pending} busy={pending} onClick={()=>scan(plan?.page??0)}><FolderInput/>{d.scan}</Button>
    </div>
    <p className="text-xs text-muted-foreground">{d.hint}</p>
    {note&&<p role="status">{note}</p>}
    {plan && !done && <>
      <p>{d.ready} · {plan.items.length} / {d.current} · {plan.current} / {d.skipped} · {plan.skipped}</p>
      <p className="text-xs text-muted-foreground">{d.note}</p>
      {plan.items.length?<><ol className="max-h-72 divide-y overflow-auto rounded-lg border px-3">
        {plan.items.map((item,i)=><li key={i} className="space-y-1 break-words py-2">
          <strong>{item.name}</strong>
          <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            <span>{item.from}</span><ArrowRight className="size-3"/><span className="font-semibold text-foreground">{item.to}</span>
          </div>
        </li>)}
      </ol>
      <div className="flex flex-wrap gap-2">
        {confirm?<><Button variant="outline" onClick={()=>setConfirm(false)}>{d.cancel}</Button>
          <Button disabled={pending} onClick={move}>{d.confirm}</Button></>:
          <Button disabled={pending} onClick={()=>setConfirm(true)}>{d.move}</Button>}
      </div></>:<p>{d.empty}</p>}
    </>}
    {plan&&plan.pages>1&&<div className="flex flex-wrap items-center justify-between gap-2">
      <Button size="sm" variant="outline" disabled={pending||plan.page===0} onClick={()=>scan(plan.page-1)}>{d.prev}</Button>
      <span>{plan.page+1} / {plan.pages}</span>
      <Button size="sm" variant="outline" disabled={pending||plan.page+1>=plan.pages} onClick={()=>scan(plan.page+1)}>{d.next}</Button>
    </div>}
  </section>;
}
