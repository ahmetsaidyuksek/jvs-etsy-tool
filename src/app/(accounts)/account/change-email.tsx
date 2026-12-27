"use client";
import {useState,useTransition} from "react";
import {Mail,ShieldCheck} from "lucide-react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Dialog,DialogHeader,DialogTitle,DialogContent,DialogDescription,DialogFooter,DialogTrigger} from "@/components/ui/dialog";
import {useLocale,useT} from "@/lib/i18n/client";
import {emailChange} from "@/lib/i18n/dictionaries/email-change";
import {changeEmailAction} from "./email-action";

export function ChangeEmail({email,emailVerified,revision,hasPassword}:{email:string;emailVerified:boolean;revision:string;hasPassword:boolean}){
 const [open,setOpen]=useState(false),[sent,setSent]=useState(false);
 const [address,setAddress]=useState(""),[error,setError]=useState("");
 const [pending,start]=useTransition();
 const t=useT(),d=emailChange[useLocale()];
 function toggle(value:boolean){
   if(pending)return;
   setOpen(value);setSent(false);setAddress("");setError("");
 }
 function submit(form:FormData){
   setError("");
   start(async()=>{
     const result=await changeEmailAction(revision,form).catch(()=>({error:t("login.unavailable")}));
     if("error" in result){setError(result.error??d.invalid);return;}
     if(result.sent){setSent(true);return;}
     if(result.done){setOpen(false);toast.success(d.done);}
   });
 }
 return <div className="grid min-w-0 grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
  <div className="col-span-full flex flex-wrap items-center gap-x-2 gap-y-2">
   <Label htmlFor="account-email">{t("login.email")}</Label>
   <span id="account-email-status" className="-my-0.5 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium leading-none text-primary">
    {emailVerified&&<ShieldCheck aria-hidden="true" className="size-3.5"/>}
    {emailVerified?t("authAccount.verified"):t("authAccount.unverified")}
   </span>
  </div>
  <Input id="account-email" aria-describedby="account-email-status" type="email" value={email} readOnly autoComplete="off" title={email} className="bg-muted/50"/>
  <Dialog open={open} onOpenChange={toggle}>
    <DialogTrigger render={<Button type="button" variant="outline" disabled={!hasPassword}/>}>
      <Mail/>{d.title}
    </DialogTrigger>
    {!hasPassword&&<p className="col-span-full text-sm text-muted-foreground">{d.first}</p>}
    <DialogContent showCloseButton={!pending}>
      <DialogHeader><DialogTitle>{d.title}</DialogTitle>
        <DialogDescription className="break-words">{sent?d.sent+" "+address+". "+t("login.codeHint"):d.hint}</DialogDescription>
      </DialogHeader>
      <form key={String(sent)} action={submit} className="space-y-4">
        <input type="hidden" name="step" value={sent?"verify":"request"}/>
        {sent?<div className="space-y-2">
          <input type="hidden" name="address" value={address}/>
          <Label htmlFor="email-code">{t("login.verificationCode")}</Label>
          <Input id="email-code" name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6}/>
        </div>:<>
          <div className="space-y-2">
            <Label htmlFor="new-email">{d.address}</Label>
            <Input id="new-email" name="address" type="email" autoComplete="email" value={address} readOnly={pending} onChange={e=>setAddress(e.target.value)} required maxLength={254}/>
          </div>
          <div className="space-y-2">
            <Label htmlFor="email-password">{t("authAccount.currentPassword")}</Label>
            <Input id="email-password" name="password" type="password" autoComplete="current-password" required maxLength={1024}/>
          </div>
        </>}
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={()=>toggle(false)}>{d.cancel}</Button>
          <Button type="submit" busy={pending}>{sent?t("login.verifyEmail"):t("login.sendCode")}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
 </div>;
}
