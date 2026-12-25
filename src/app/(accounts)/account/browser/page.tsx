import { Suspense } from "react";
import { requireAccountSession } from "@/lib/auth";
import { browserAccounts } from "@/lib/auth/browser-accounts";
import { BrowserAccountList } from "@/components/browser-accounts";
import { Skeleton } from "@/components/ui/skeleton";

async function Accounts() {
  const session = await requireAccountSession();
  return <BrowserAccountList accounts={await browserAccounts(session)}/>;
}

export default function Page() {
  return <Suspense fallback={<Skeleton className="mx-auto h-56 max-w-2xl"/>}><Accounts/></Suspense>;
}
