import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireAccountSession } from "@/lib/auth";
import { currentShopState } from "@/lib/etsy/shop-view";
import { Skeleton } from "@/components/ui/skeleton";
async function Workspace() {
  const session=await requireAccountSession();
  const state=await currentShopState(session);
  return redirect(state.view.legacyBusiness||state.shops.some(s=>!s.archivedAt)?"/":"/shops");
}
export default function WorkspacePage() { return <Suspense fallback={<Skeleton className="h-72 w-full"/>}><Workspace/></Suspense>; }
