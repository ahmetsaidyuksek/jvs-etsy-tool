"use client";
import { useState } from "react";
import { Calculator, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveDashboardExpensesAction } from "@/app/(dashboard)/dashboard-actions";
import { useT } from "@/lib/i18n/client";
import { useTrackedTransition } from "@/lib/ux/pending";
import { useRouter } from "@/lib/ux/router";
import type { ExpenseValues } from "@/lib/etsy/dashboard-metrics";
const keys=["etsyFees","production","shipping","ads","other"] as const;
type Fields=Record<(typeof keys)[number],string>;
function valuesOf(expenses:ExpenseValues|null,scale:number):Fields{return Object.fromEntries(keys.map(k=>[k,expenses?String(expenses[k]/scale):""])) as Fields;}
export function ExpenseEditor({shopId,name,from,to,currency,scale,expenses}:{shopId:string;name:string;from:string;to:string;currency:string;scale:number;expenses:ExpenseValues|null}){
  const t=useT(),router=useRouter(),[open,setOpen]=useState(false),[values,setValues]=useState(()=>valuesOf(expenses,scale)),[pending,start]=useTrackedTransition();
  return <Dialog open={open} onOpenChange={v=>{if(v)setValues(valuesOf(expenses,scale));setOpen(v);}}>
    <DialogTrigger render={<Button variant="outline" size="sm" className="whitespace-nowrap"/>}><Calculator className="size-4"/>{expenses?t("shopDash.editExpenses"):t("shopDash.addExpenses")}</DialogTrigger>
    <DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>{t("shopDash.expenses")} · {name}</DialogTitle><DialogDescription>{from} — {to} · {currency}<br/>{t("shopDash.expenseHint")}</DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={e=>{e.preventDefault();start(async()=>{const result=await saveDashboardExpensesAction({shopId,from,to,currency,values});if(result.ok){setOpen(false);toast.success(t("shopDash.saved"));router.refresh();}else toast.error(result.error);});}}>
        {keys.map(k=><div key={k} className="space-y-1"><Label htmlFor={"expense-"+k}>{t(`shopDash.${k}`)}</Label><div className="flex items-center gap-2"><Input id={"expense-"+k} required inputMode="decimal" value={values[k]} onChange={e=>setValues(v=>({...v,[k]:e.target.value}))} placeholder="0"/><span className="text-xs text-muted-foreground">{currency}</span></div></div>)}
        <DialogFooter><Button type="submit" disabled={pending}>{pending&&<Loader2 className="size-4 animate-spin"/>}{t("shopDash.save")}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
