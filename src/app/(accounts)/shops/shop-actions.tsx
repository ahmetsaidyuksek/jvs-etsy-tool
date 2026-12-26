"use client";
import { useState } from "react";
import { Archive, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/client";
import { useRouter } from "@/lib/ux/router";
import { useTrackedTransition } from "@/lib/ux/pending";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { archiveShopAction } from "./actions";

export function ShopActions({id,archived}:{id:string;archived:boolean}) {
  const t=useT(),router=useRouter(),[open,setOpen]=useState(false),[pending,start]=useTrackedTransition();
  return <div className="pointer-events-none relative z-20 flex flex-wrap gap-2 [&>a]:pointer-events-auto [&>button]:pointer-events-auto">
    <Button variant={archived?"default":"outline"} nativeButton={false} render={<a href={"/api/etsy/connect?mode=manage&shop="+encodeURIComponent(id)}/>}>
      <RefreshCw/>{t("shops.reconnect")}
    </Button>
    {!archived&&<Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" disabled={pending}/> }><Archive/>{t("shops.archive")}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("shops.archive")}</DialogTitle><DialogDescription>{t("shops.archiveConfirm")}</DialogDescription></DialogHeader>
        <DialogFooter showCloseButton>
          <Button variant="destructive" disabled={pending} onClick={()=>start(async()=>{
            const res=await archiveShopAction(id);
            if(res.ok){setOpen(false);toast.success(t("shops.archived"));router.refresh();}
            else toast.error(res.error);
          })}>{t("shops.archive")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </div>;
}
