import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireAccountSession } from "@/lib/auth";
import { currentShopState } from "@/lib/etsy/shop-view";
import { Skeleton } from "@/components/ui/skeleton";
async function Workspace() {
  const session=await requireAccountSession();
  return redirect((await currentShopState(session)).view.legacyBusiness?"/":"/shops");
}
export default function WorkspacePage() { return <Suspense fallback={<Skeleton className="h-72 w-full"/>}><Workspace/></Suspense>; }
