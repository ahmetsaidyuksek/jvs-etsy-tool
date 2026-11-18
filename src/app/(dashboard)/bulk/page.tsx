import { Suspense } from "react";
import { BulkGridLoader } from "@/components/bulk/bulk-grid-loader";
import type { BulkFilter, InitialRow } from "@/components/bulk/bulk-grid";
import { Skeleton } from "@/components/ui/skeleton";
import { rowFromListing } from "@/lib/bulk/columns";
import { loadEtsyOptions } from "@/lib/etsy/load-options";
import type { SyncStatus } from "@/lib/listing-types";
import { listListingsFull } from "@/lib/repositories/listings";

const MAX_ROWS = 1000;

type SearchParams = Record<string, string | string[] | undefined>;

function parseFilter(sp: SearchParams): BulkFilter {
  const f = typeof sp.filter === "string" ? sp.filter : undefined;
  return f === "unsynced" || f === "error" ? f : "all";
}

const FILTER_STATUSES: Record<BulkFilter, SyncStatus[] | undefined> = {
  all: undefined,
  unsynced: ["local", "dirty", "error"],
  error: ["error"],
};

async function BulkContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filter = parseFilter(await searchParams);
  const [listings, options] = await Promise.all([
    listListingsFull({ syncStatuses: FILTER_STATUSES[filter], take: MAX_ROWS }),
    loadEtsyOptions(),
  ]);

  const initialRows: InitialRow[] = listings.map((l) => ({
    id: l.id,
    values: rowFromListing(l),
    sync: l.syncStatus,
    syncError: l.syncError,
    locks: l.lockedGroups,
    profileId: l.profileId,
  }));

  return (
    <BulkGridLoader
      key={filter}
      initialRows={initialRows}
      filter={filter}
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
