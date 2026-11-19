import { Suspense } from "react";
import { BulkGridLoader } from "@/components/bulk/bulk-grid-loader";
import type { BulkFilter, BulkOrigin, BulkReady, InitialRow } from "@/components/bulk/bulk-grid";
import { Skeleton } from "@/components/ui/skeleton";
import { rowFromListing } from "@/lib/bulk/columns";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import { LISTING_ORIGINS, type SyncStatus } from "@/lib/listing-types";
import { computeReadiness } from "@/lib/readiness/load";
import { listListingsFull } from "@/lib/repositories/listings";

const MAX_ROWS = 1000;

type SearchParams = Record<string, string | string[] | undefined>;

function parseFilter(sp: SearchParams): BulkFilter {
  const f = typeof sp.filter === "string" ? sp.filter : undefined;
  return f === "unsynced" || f === "error" ? f : "all";
}

function parseOrigin(sp: SearchParams): BulkOrigin {
  return LISTING_ORIGINS.find((o) => o === sp.origin) ?? "all";
}

function parseReady(sp: SearchParams): BulkReady {
  const r = typeof sp.ready === "string" ? sp.ready : undefined;
  return r === "errors" || r === "warnings" ? r : "all";
}

const FILTER_STATUSES: Record<BulkFilter, SyncStatus[] | undefined> = {
  all: undefined,
  unsynced: ["local", "dirty", "error"],
  error: ["error"],
};

async function BulkContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const filter = parseFilter(sp);
  const origin = parseOrigin(sp);
  const ready = parseReady(sp);
  const [allListings, options] = await Promise.all([
    listListingsFull({
      syncStatuses: FILTER_STATUSES[filter],
      origin: origin === "all" ? undefined : origin,
      take: MAX_ROWS,
    }),
    loadEtsyOptions(),
  ]);

  // Yayina hazirlik: baglam bir kez toplu yuklenir; filtre varsa yalnizca uyanlar gosterilir
  const readiness = await computeReadiness(allListings);
  const listings =
    ready === "all"
      ? allListings
      : allListings.filter((l) => {
          const r = readiness.get(l.id);
          return r?.applicable && (ready === "errors" ? r.errors > 0 : r.warnings > 0);
        });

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
    <BulkGridLoader
      key={`${filter}:${origin}:${ready}`}
      initialRows={initialRows}
      filter={filter}
      origin={origin}
      ready={ready}
      options={{
        shipping: options.shippingProfiles,
        returns: options.returnPolicies,
        taxonomy: options.taxonomy,
        error: options.error,
      }}
    />
  );
}

function BulkSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-[480px] w-full" />
    </div>
  );
}

export default function BulkPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Toplu Düzenle</h1>
        <p className="text-muted-foreground">
          Listelemeleri Excel gibi düzenleyin, şablon dosyasını içe aktarın ve seçtiklerinizi Etsy&apos;ye gönderin.
        </p>
      </div>
      <Suspense fallback={<BulkSkeleton />}>
        <BulkContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
