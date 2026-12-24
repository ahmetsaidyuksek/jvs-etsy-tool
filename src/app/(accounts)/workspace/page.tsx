import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireAccountSession } from "@/lib/auth";
import { Skeleton } from "@/components/ui/skeleton";
async function Workspace() {
  const session=await requireAccountSession();
  return redirect(session.legacyAccess?"/":"/shops");
}
export default function WorkspacePage() { return <Suspense fallback={<Skeleton className="h-72 w-full"/>}><Workspace/></Suspense>; }
