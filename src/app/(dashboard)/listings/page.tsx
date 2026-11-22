import { HeaderCheck, RowCheck, SelectionProvider } from "@/components/trash/selection";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ImageIcon, Lock, Sheet, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ListingRowActions } from "@/components/listings/listing-row-actions";
import { ListingsFilters } from "@/components/listings/listings-filters";
import { AdsSwitch } from "@/components/listings/ads-switch";
import { SyncAllButton } from "@/components/listings/sync-all-button";
import { MissingBadge, StateBadge, SyncBadge } from "@/components/listings/status-badges";
import {
  LISTING_ORIGINS,
  LISTING_STATES,
  SYNC_STATUSES,
  type ListingOrigin,
  type ListingState,
  type SyncStatus,
} from "@/lib/listing-types";
import { getConnectionStatus } from "@/lib/etsy";
import { countListings, listListingIds, listListings } from "@/lib/repositories/listings";
import { ReadinessBadge } from "@/components/readiness/readiness-badge";
import { computeReadinessByIds } from "@/lib/readiness/load";

const PAGE_SIZE = 20;
const MAX_TAGS = 13;

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function parseFilters(sp: SearchParams) {
  const q = (firstParam(sp.q) ?? "").trim();
  const state = LISTING_STATES.find((s) => s === firstParam(sp.state)) as ListingState | undefined;
  const sync = SYNC_STATUSES.find((s) => s === firstParam(sp.sync)) as SyncStatus | undefined;
  const origin = LISTING_ORIGINS.find((o) => o === firstParam(sp.origin)) as ListingOrigin | undefined;
  const pageNum = Number(firstParam(sp.page));
  const page = Number.isInteger(pageNum) && pageNum > 0 ? pageNum : 1;
  const adsParam = firstParam(sp.ads);
  const ads: "on" | "off" | undefined = adsParam === "on" || adsParam === "off" ? adsParam : undefined;
  const missing = firstParam(sp.missing) === "1" ? "1" : undefined;
  const readyParam = firstParam(sp.ready);
  const ready: "errors" | "warnings" | undefined = readyParam === "errors" || readyParam === "warnings" ? readyParam : undefined;
  return { q, state, sync, origin, ads, missing, ready, page };
}

/** Sayfa baglantisi; mevcut filtreleri korur. */
function pageHref(f: { q: string; state?: string; sync?: string; origin?: string; ads?: string; missing?: string; ready?: string }, page: number): string {
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.state) params.set("state", f.state);
  if (f.sync) params.set("sync", f.sync);
  if (f.origin) params.set("origin", f.origin);
  if (f.ads) params.set("ads", f.ads);
  if (f.missing) params.set("missing", f.missing);
  if (f.ready) params.set("ready", f.ready);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/listings?${qs}` : "/listings";
}

const dateFormatter = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Istanbul",
});

async function ListingsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const { q, state, sync, origin, ads, missing, ready, page } = parseFilters(sp);
  const filters = { state, syncStatus: sync, origin, ads, missing: missing === "1", search: q || undefined };

  let total: number;
  let currentPage: number;
  let listings: Awaited<ReturnType<typeof listListings>>;
  let readiness: Awaited<ReturnType<typeof computeReadinessByIds>>;
  if (ready) {
    // "Yayina hazirlik" filtresi: uyan tum ilanlarin hazirligi hesaplanir (toplu), sonra sayfalanir
    const allIds = await listListingIds(filters);
    const all = await computeReadinessByIds(allIds);
    const matching = allIds.filter((id) => {
      const r = all.get(id);
      return r?.applicable && (ready === "errors" ? r.errors > 0 : r.warnings > 0);
    });
    total = matching.length;
    currentPage = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
    const pageIds = matching.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    listings = pageIds.length > 0 ? await listListings({ ...filters, ids: pageIds, take: PAGE_SIZE }) : [];
    readiness = all;
  } else {
    total = await countListings(filters);
    currentPage = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
    listings = await listListings({ ...filters, take: PAGE_SIZE, skip: (currentPage - 1) * PAGE_SIZE });
    readiness = await computeReadinessByIds(listings.map((l) => l.id));
  }
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const hasFilters = Boolean(q || state || sync || origin || ads || missing || ready);
  const from = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const to = Math.min(currentPage * PAGE_SIZE, total);
  const filterParams = { q, state, sync, origin, ads, missing, ready };

  return (
    <div className="space-y-4">
      <ListingsFilters
        initialQ={q}
        initialState={state ?? "all"}
        initialSync={sync ?? "all"}
        initialOrigin={origin ?? "all"}
        initialAds={ads ?? "all"}
        initialMissing={missing ?? "all"}
        initialReady={ready ?? "all"}
      />

      {listings.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <p className="font-medium">
            {hasFilters ? "Filtrelere uyan listeleme yok." : "Henüz listeleme yok."}
          </p>
          {!hasFilters && (
            <>
              <p className="text-sm text-muted-foreground">Listelerinizi CSV veya Excel dosyasından içe aktararak başlayın.</p>
              <Link href="/bulk" className={buttonVariants()}>
                <Upload /> İçe Aktar (CSV/Excel)
              </Link>
            </>
          )}
        </div>
      ) : (
        <SelectionProvider kind="listing" noun="ilan">
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <HeaderCheck ids={listings.map((l) => l.id)} />
                </TableHead>
                <TableHead className="w-16">Görsel</TableHead>
                <TableHead>Başlık</TableHead>
                <TableHead>Fiyat</TableHead>
                <TableHead className="text-right">Adet</TableHead>
                <TableHead>Durum</TableHead>
                <TableHead>Senkron</TableHead>
                <TableHead>Hazırlık</TableHead>
                <TableHead>Ads</TableHead>
                <TableHead>Etiket</TableHead>
                <TableHead>Güncellendi</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">İşlemler</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {listings.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>
                    <RowCheck id={l.id} label={l.title} />
                  </TableCell>
                  <TableCell>
                    {l.firstImageUrl ? (
                      /* Harici gorseller (Etsy CDN) icin next/image yerine duz img */
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={l.firstImageUrl} alt="" className="size-12 rounded-md bg-muted object-cover" />
                    ) : (
                      <div className="flex size-12 items-center justify-center rounded-md bg-muted text-muted-foreground">
                        <ImageIcon className="size-5" />
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="max-w-xs">
                    <Link href={`/listings/${l.id}`} className="block truncate font-medium hover:underline" title={l.title}>
                      {l.title}
                    </Link>
                    {l.origin === "imported" && (
                      <Badge variant="outline" className="mt-0.5" title="Mağazadan içe aktarıldı; Etsy'ye karşı salt okunur">
                        <Lock /> İçe aktarıldı
                      </Badge>
                    )}
                    {l.sku && <span className="block truncate text-xs text-muted-foreground">SKU: {l.sku}</span>}
                  </TableCell>
                  <TableCell className="tabular-nums">${(l.price / 100).toFixed(2)}</TableCell>
                  <TableCell className="text-right tabular-nums">{l.quantity}</TableCell>
                  <TableCell>
                    <StateBadge state={l.state} />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <SyncBadge status={l.syncStatus} error={l.syncError} />
                      <MissingBadge at={l.etsyMissingAt} />
                    </div>
                  </TableCell>
                  <TableCell>
                    <ReadinessBadge result={readiness.get(l.id)} />
                  </TableCell>
                  <TableCell>
                    <AdsSwitch id={l.id} initial={l.adsEnabled} />
                  </TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">
                    {l.tags.length}/{MAX_TAGS}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{dateFormatter.format(l.updatedAt)}</TableCell>
                  <TableCell>
                    <ListingRowActions id={l.id} title={l.title} etsyListingId={l.etsyListingId} origin={l.origin} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        </SelectionProvider>
      )}

      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground tabular-nums">
            {from}–{to} / Toplam {total}
          </span>
          <div className="flex gap-2">
            {currentPage > 1 ? (
              <Link
                href={pageHref(filterParams, currentPage - 1)}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Önceki
              </Link>
            ) : (
              <Button variant="outline" size="sm" disabled>
                Önceki
              </Button>
            )}
            {currentPage < pageCount ? (
              <Link
                href={pageHref(filterParams, currentPage + 1)}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Sonraki
              </Link>
            ) : (
              <Button variant="outline" size="sm" disabled>
                Sonraki
              </Button>
            )}
          </div>
        </div>
      )}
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

async function SyncSlot() {
  await connection();
  const status = await getConnectionStatus();
  return <SyncAllButton connected={status.connected} />;
}

export default function ListingsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Listelemeler</h1>
          <p className="text-muted-foreground">Etsy ilanlarınızı yönetin ve Etsy&apos;ye gönderin.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Suspense fallback={null}>
            <SyncSlot />
          </Suspense>
          <Link href="/bulk" className={buttonVariants({ variant: "outline" })}>
            <Sheet /> Toplu Düzenle
          </Link>
          <Link href="/bulk" className={buttonVariants()}>
            <Upload /> İçe Aktar (CSV/Excel)
          </Link>
        </div>
      </div>
      <Suspense fallback={<ListingsSkeleton />}>
        <ListingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
