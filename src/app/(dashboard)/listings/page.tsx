import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { requireSession, requireAccountSession } from "@/lib/auth";
import { currentShopState } from "@/lib/etsy/shop-view";
import { ScopedListings } from "@/components/shops/scoped-views";
import Link from "@/components/ui/navigation-link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BulkGridLoader } from "@/components/bulk/bulk-grid-loader";
import type { InitialRow } from "@/components/bulk/bulk-grid";
import { ListingsFilters } from "@/components/listings/listings-filters";
import { LIST_PAGE_SIZE, ListingsListView } from "@/components/listings/listings-list-view";
import { ListingsMoreMenu } from "@/components/listings/listings-more-menu";
import { SelectionScope } from "@/components/listings/selection-scope";
import { ViewSwitch } from "@/components/listings/view-switch";
import { rowFromListing } from "@/lib/bulk/columns";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import { getT } from "@/lib/i18n/server";
import {
  filtersScope,
  hasActiveFilters,
  parseListingsQuery,
  syncStatusesFor,
  type ListingsQuery,
  type SearchParamsRecord,
} from "@/lib/listings/filters";
import { computeReadiness, computeReadinessByIds } from "@/lib/readiness/load";
import { computeSeoByIds } from "@/lib/seo/load";
import { countListings, listListingIds, listListings, listListingsFull } from "@/lib/repositories/listings";
import { listProfiles } from "@/lib/repositories/profiles";
import { listSections } from "@/lib/repositories/sections";

/** Tablo gorunumunde en fazla bu kadar satir yuklenir. */
const MAX_TABLE_ROWS = 1000;

type PageProps = { searchParams: Promise<SearchParamsRecord> };

function repoFilters(q: ListingsQuery) {
  return {
    state: q.state,
    syncStatuses: syncStatusesFor(q.sync),
    origin: q.origin,
    ads: q.ads,
    missing: q.missing,
    search: q.q || undefined,
    sectionId: q.section,
    profileId: q.profile,
    ids: q.ids,
  };
}

async function MoreMenuSlot({ query }: { query: ListingsQuery }) {
  await connection();
  return <ListingsMoreMenu filters={query} />;
}

async function ListingsHeader({ searchParams }: PageProps) {
  const query = parseListingsQuery(await searchParams);
  const { t } = await getT();
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("listings.title")}</h1>
        <p className="text-muted-foreground">{t("listings.subtitle")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ViewSwitch view={query.view} filters={query} />
        <Link href="/new-product" className={buttonVariants()}>
          <Plus /> {t("listings.newProduct")}
        </Link>
        <Suspense fallback={<Skeleton className="size-8 rounded-lg" />}>
          <MoreMenuSlot query={query} />
        </Suspense>
      </div>
    </div>
  );
}

async function ListingsContent({ searchParams }: PageProps) {
  await requireSession();
  const query = parseListingsQuery(await searchParams);
  const { t } = await getT();
  const filters = repoFilters(query);
  const { ready, page } = query;

  const [sections, profiles] = await Promise.all([listSections(), listProfiles()]);
  const filterBar = (
    <ListingsFilters
      filters={query}
      view={query.view}
      sections={sections.map((s) => ({ id: s.id, name: s.name }))}
      profiles={profiles.map((p) => ({ id: p.id, name: p.name }))}
    />
  );
  const scope = filtersScope(query);

  if (query.view === "table") {
    const [all, options] = await Promise.all([listListingsFull({ ...filters, take: MAX_TABLE_ROWS }), loadEtsyOptions()]);
    // Yayina hazirlik: baglam bir kez toplu yuklenir; filtre varsa yalnizca uyanlar gosterilir
    const readiness = await computeReadiness(all, t);
    const listings = ready
      ? all.filter((l) => {
          const r = readiness.get(l.id);
          return r?.applicable && (ready === "errors" ? r.errors > 0 : r.warnings > 0);
        })
      : all;
    const initialRows: InitialRow[] = listings.map((l) => ({
      id: l.id,
      values: rowFromListing(l),
      sync: l.syncStatus,
      syncError: l.syncError,
      locks: l.lockedGroups,
      profileId: l.profileId,
      origin: l.origin,
      readiness: readiness.get(l.id),
    }));
    return (
      <div className="min-w-0 space-y-3">
        <SelectionScope scope={scope} />
        {filterBar}
        <BulkGridLoader
          key={scope}
          initialRows={initialRows}
          truncated={all.length >= MAX_TABLE_ROWS}
          openImport={query.import}
          options={{
            shipping: options.shippingProfiles,
            returns: options.returnPolicies,
            taxonomy: options.taxonomy,
            error: options.error,
          }}
        />
      </div>
    );
  }

  let total: number;
  let currentPage: number;
  let listings: Awaited<ReturnType<typeof listListings>>;
  let readinessMap: Awaited<ReturnType<typeof computeReadinessByIds>>;
  if (ready) {
    // "Yayina hazirlik" filtresi: uyan tum ilanlarin hazirligi hesaplanir (toplu), sonra sayfalanir
    const allIds = await listListingIds(filters);
    const all = await computeReadinessByIds(allIds, t);
    const matching = allIds.filter((id) => {
      const r = all.get(id);
      return r?.applicable && (ready === "errors" ? r.errors > 0 : r.warnings > 0);
    });
    total = matching.length;
    currentPage = Math.min(page, Math.max(1, Math.ceil(total / LIST_PAGE_SIZE)));
    const pageIds = matching.slice((currentPage - 1) * LIST_PAGE_SIZE, currentPage * LIST_PAGE_SIZE);
    listings = pageIds.length > 0 ? await listListings({ ...filters, ids: pageIds, take: LIST_PAGE_SIZE }) : [];
    readinessMap = all;
  } else {
    total = await countListings(filters);
    currentPage = Math.min(page, Math.max(1, Math.ceil(total / LIST_PAGE_SIZE)));
    listings = await listListings({ ...filters, take: LIST_PAGE_SIZE, skip: (currentPage - 1) * LIST_PAGE_SIZE });
    readinessMap = await computeReadinessByIds(listings.map((l) => l.id), t);
  }

  return (
    <div className="min-w-0 space-y-3">
      <SelectionScope scope={scope} />
      {filterBar}
      <ListingsListView
        t={t}
        listings={listings}
        readiness={readinessMap}
        seo={await computeSeoByIds(listings.map((l) => l.id))}
        sectionNames={new Map(sections.map((s) => [s.id, s.name]))}
        total={total}
        page={currentPage}
        filters={query}
        hasFilters={hasActiveFilters(query)}
      />
    </div>
  );
}

function ListingsSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

async function ListingsPageContent({searchParams}:PageProps){
  const session=await requireAccountSession(),state=await currentShopState(session);
  if(!state.shops.some(shop => shop.id === state.view.selectedId && !shop.archivedAt))return <ScopedListings groupName={state.view.groupName} session={session} shops={state.shops} selectedId={state.view.selectedId} params={await searchParams}/>;
  const selected = state.shops.find(shop => shop.id === state.view.selectedId);
  return (
    <div className="mx-auto w-full max-w-[1800px] min-w-0 space-y-5">
      {selected && <a className="text-sm font-medium underline" href="/shops">{selected.name || selected.etsyShopId} · Etsy #{selected.etsyShopId}</a>}
      <Suspense fallback={<Skeleton className="h-14 w-full" />}>
        <ListingsHeader searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<ListingsSkeleton />}>
        <ListingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function ListingsPage(props:PageProps){return <Suspense fallback={<ListingsSkeleton/>}><ListingsPageContent {...props}/></Suspense>;}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/listings" {...props} owner={()=><ListingsPage {...props}/>}/>;
}
