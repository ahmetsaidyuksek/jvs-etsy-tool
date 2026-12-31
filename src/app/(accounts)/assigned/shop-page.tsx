import { MockupLabLink } from "@/components/mockup-lab-link";
import {Suspense,type ReactNode} from "react";
import {redirect} from "next/navigation";
import {requireAccountSession} from "@/lib/auth";
import {currentShopState} from "@/lib/etsy/shop-view";
import {getT} from "@/lib/i18n/server";
import {sharedRoutes} from "@/lib/team/navigation";
import {NAV_ITEMS} from "@/lib/nav";
import {Skeleton} from "@/components/ui/skeleton";
import {assignedResources} from "@/lib/i18n/dictionaries/assigned-resources";
import {sharedWork} from "@/lib/i18n/dictionaries/shared-work";
import {sharedSwitcher} from "@/lib/i18n/dictionaries/shared-switcher";
import {Market} from "./market";
import {TaggedFiles} from "@/components/tagged-files";

export type ShopPageProps={searchParams:Promise<Record<string,string|string[]|undefined>>};
type Props=ShopPageProps & {path:string;owner:()=>ReactNode};

async function Content({path,searchParams,owner}:Props){
  const session=await requireAccountSession();
  const {view}=await currentShopState(session);
  if(view.lostShared)redirect("/shops?unavailable=1");
  const access=view.shared;
  if(!access)return owner();
  if(!sharedRoutes(access.keys,access.isAdmin).includes(path))redirect("/");
  const query=await searchParams;
  const {locale,t}=await getT(),d=sharedWork[locale];
  const title=NAV_ITEMS.find(i=>i.href===path)!;
  const props={session,access,path,query};
  const content=path==="/" || path==="/sales" || path==="/activity"
    ? (await import("./metrics-pages")).MetricsPage
    : path==="/listings" || path==="/new-product"
      ? (await import("./listing-pages")).ListingPage
      : (await import("./library-pages")).LibraryPage;
  const Page=content;
  const market=access.keys.filter(k=>path==="/sales"?k==="sales.buyer":path==="/sections"?k==="sections.sync":
    path==="/listings" && (k==="listings.push" || k==="sync.apply" || k==="sync.preview"));
  return <div key={access.shopRecordId} className="mx-auto min-w-0 max-w-7xl space-y-5 text-sm [&_h2]:font-semibold">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0"><h1 className="text-2xl font-semibold tracking-tight">{t(title.labelKey)}</h1>
        <p className="mt-1 break-words text-muted-foreground">{access.name} · {access.workspace}</p>
      </div>
      {path==="/" && <MockupLabLink/>}
      <span className="rounded-full border bg-card px-3 py-1 text-xs font-medium">{access.roleName??sharedSwitcher[locale].custom}</span>
    </header>
    {query.result&&<p role="status" className="rounded-lg border bg-muted p-3">{query.result==="partial"?assignedResources[locale].partial:query.result==="saved"?d.saved:d.blocked}</p>}
    {path==="/designs" && <TaggedFiles/>}
    <Page {...props}/>
    {!!market.length&&<Market session={session} keys={market} id={access.shopRecordId}/>}
  </div>;
}

// A lazy owner renderer keeps owner data and owner-only actions out of the
// shared response, including streamed headers and nested Suspense fallbacks.
export function ShopPage(props:Props){
  return <Suspense fallback={<Skeleton className="h-64 w-full"/>}><Content {...props}/></Suspense>;
}
