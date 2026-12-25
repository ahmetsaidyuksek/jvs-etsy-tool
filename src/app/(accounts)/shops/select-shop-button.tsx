"use client";
import { toast } from "sonner";
import { ArrowUpRight, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTrackedTransition } from "@/lib/ux/pending";
import { selectShopAction } from "./actions";

export function SelectShopButton({id,label,icon,destination}:{id:string;label:string;destination?:string;icon:"all"|"open"}) {
  const [pending,start]=useTrackedTransition();
  return <Button variant="outline" disabled={pending} aria-busy={pending} onClick={()=>start(async()=>{
    const result=await selectShopAction(id, destination);
    if(result?.error)toast.error(result.error);
  })} className="max-w-full">{icon==="all"&&<LayoutGrid/>}<span className="truncate">{label}</span>{icon==="open"&&<ArrowUpRight/>}</Button>;
}
