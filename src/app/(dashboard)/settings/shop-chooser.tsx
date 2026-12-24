"use client";
import { Store,Settings2 } from "lucide-react";
import { useTrackedTransition } from "@/lib/ux/pending";
import { selectShopAction } from "@/app/(accounts)/shops/actions";
import { Button } from "@/components/ui/button";
import { Card,CardHeader,CardTitle,CardContent } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import { toast } from "sonner";

export function SettingsShopChooser({shops}:{shops:{id:string;name:string}[]}){
  const t=useT(),[pending,start]=useTrackedTransition();
  return <Card><CardHeader><CardTitle>{t("shops.manage")}</CardTitle></CardHeader><CardContent className="grid gap-3 md:grid-cols-2">
    {shops.map(s=><Button key={s.id} variant="outline" className="h-auto min-h-14 justify-between" disabled={pending} onClick={()=>start(async()=>{const result=await selectShopAction(s.id,"/settings");if(result?.error)toast.error(result.error);})}><Store/>{s.name}<Settings2/></Button>)}
    {!shops.length&&<p className="text-sm text-muted-foreground">{t("shops.firstDescription")}</p>}
  </CardContent></Card>;
}
