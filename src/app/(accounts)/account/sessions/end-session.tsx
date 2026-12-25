"use client";
import {useState,useTransition} from "react";
import {LogOut} from "lucide-react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter,DialogTrigger} from "@/components/ui/dialog";
import {Input} from "@/components/ui/input";
import {accountSessionsText} from "@/lib/i18n/dictionaries/account-sessions";
import type {Locale} from "@/lib/i18n/config";
import {endSessionAction} from "../actions";

type Props={locale:Locale;target:string;label:string;current?:boolean;description?:string};
export function EndSession({locale,target,label,current,description}:Props){
  const d=accountSessionsText[locale];
  const [open,setOpen]=useState(false);
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  const prompt=target==="all"?d.allPrompt:target==="others"?d.othersPrompt:current?d.currentPrompt:d.onePrompt;
  function submit(form:FormData){
    const code=String(form.get("code")??"");
    setError("");
    start(async()=>{
      const result=await endSessionAction(target,code);
      if(result==="ended" || result==="changed"){
        setOpen(false);
        if(result==="ended")toast.success(d.ended);
        else toast.info(d.changed);
      }else if(result!=="signedOut"){
        setError(result==="unavailable"?d.failed:d[result]);
      }
    });
  }
  return <Dialog open={open} onOpenChange={value=>{if(!pending){setError("");setOpen(value)}}}>
    <DialogTrigger render={<Button type="button" variant="outline" className="text-destructive hover:text-destructive" />}>
      <LogOut/>{label}
    </DialogTrigger>
    <DialogContent showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>{d.confirm}</DialogTitle>
        <DialogDescription>{prompt}</DialogDescription>
      </DialogHeader>
      {description&&<p className="break-words rounded-lg bg-muted p-3 text-sm">{description}</p>}
      <form action={submit} className="space-y-4">
        <label className="grid gap-2 text-sm font-medium">{d.code}
          <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6}
            required disabled={pending} className="text-center font-mono text-lg tracking-[0.3em]"/>
        </label>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={pending} onClick={()=>setOpen(false)}>{d.cancel}</Button>
          <Button type="submit" variant="destructive" busy={pending}>{label}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
