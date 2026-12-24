import Link from "@/components/ui/navigation-link";
import { ImageIcon, Lock, Plus, Upload } from "lucide-react";
import { etsyImageSize } from "@/lib/etsy/image-url";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReadinessBadge, type ReadinessSummary } from "@/components/readiness/readiness-badge";
import { SeoBadge, type SeoSummary } from "@/components/seo/seo-badge";
import type { TFunction } from "@/lib/i18n/translate";
import type { ListingListItemDTO } from "@/lib/listing-types";
import { LISTINGS_PATH, buildListingsHref, type ListingsFilters } from "@/lib/listings/filters";
import { ListingRowActions } from "./listing-row-actions";
import { ListingsSelectionBar } from "./listings-selection-bar";
import { HeaderCheck, RowCheck } from "./selection-checks";
import { MissingBadge, StateBadge, SyncBadge } from "./status-badges";

export const LIST_PAGE_SIZE = 20;

type Props = {
  t: TFunction;
  listings: ListingListItemDTO[];
  readiness: Map<string, ReadinessSummary>;
  seo: Map<string, SeoSummary>;
  sectionNames: Map<string, string>;
  total: number;
  page: number;
  filters: ListingsFilters;
  hasFilters: boolean;
};

/** Sade liste gorunumu: gorsel, baslik/SKU, bolum, fiyat, hazirlik ve senkron durumu; islemler satir menusunde. */
export function ListingsListView({ t, listings, readiness, seo, sectionNames, total, page, filters, hasFilters }: Props) {
  const pageCount = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * LIST_PAGE_SIZE + 1;
  const to = Math.min(page * LIST_PAGE_SIZE, total);

  if (listings.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
        <p className="font-medium">{hasFilters ? t("listings.list.emptyFiltered") : t("listings.list.empty")}</p>
        {hasFilters ? (
          <Link href={LISTINGS_PATH} className={buttonVariants({ variant: "outline" })}>
            {t("listings.filters.clear")}
          </Link>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("listings.list.emptyHint")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/new-product" className={buttonVariants()}>
                <Plus /> {t("listings.newProduct")}
              </Link>
              <Link href={`${buildListingsHref({}, { view: "table" })}&import=1`} className={buttonVariants({ variant: "outline" })}>
                <Upload /> {t("listings.menu.import")}
              </Link>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ListingsSelectionBar />
      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">
                <HeaderCheck ids={listings.map((l) => l.id)} />
              </TableHead>
              <TableHead className="w-16">
                <span className="sr-only">{t("listings.list.image")}</span>
              </TableHead>
              <TableHead>{t("listings.list.title")}</TableHead>
              <TableHead className="hidden md:table-cell">{t("listings.list.section")}</TableHead>
              <TableHead>{t("listings.list.price")}</TableHead>
              <TableHead>{t("listings.list.readiness")}</TableHead>
              <TableHead>{t("seo.column")}</TableHead>
              <TableHead>{t("listings.list.sync")}</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">{t("listings.list.actions")}</span>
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
                    <img src={etsyImageSize(l.firstImageUrl, "170x135")} alt="" loading="lazy" decoding="async" className="size-12 rounded-md bg-muted object-cover" />
                  ) : (
                    <div className="flex size-12 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <ImageIcon className="size-5" />
                    </div>
                  )}
                </TableCell>
                <TableCell className="max-w-md">
                  <Link href={`/listings/${l.id}`} className="block truncate font-medium hover:underline" title={l.title}>
                    {l.title}
                  </Link>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                    {l.sku && <span className="truncate">{l.sku}</span>}
                    <StateBadge state={l.state} />
                    {l.origin === "imported" && (
                      <Badge variant="outline" title={t("listings.list.importedTitle")}>
                        <Lock /> {t("listings.origin.imported")}
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="hidden max-w-40 truncate text-muted-foreground md:table-cell">
                  {(l.sectionId && sectionNames.get(l.sectionId)) || "—"}
                </TableCell>
                <TableCell className="tabular-nums">{l.currencyCode} {(l.price / 100).toFixed(2)}</TableCell>
                <TableCell>
                  <ReadinessBadge result={readiness.get(l.id)} />
                </TableCell>
                <TableCell>
                  <SeoBadge result={seo.get(l.id)} />
                </TableCell>
                <TableCell>
                  <div className="flex flex-col items-start gap-1">
                    <SyncBadge status={l.syncStatus} error={l.syncError} />
                    <MissingBadge at={l.etsyMissingAt} />
                  </div>
                </TableCell>
                <TableCell>
                  <ListingRowActions id={l.id} title={l.title} etsyListingId={l.etsyListingId} origin={l.origin} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground tabular-nums">{t("listings.list.range", { from, to, total })}</span>
        <div className="flex gap-2">
          {page > 1 ? (
            <Link href={buildListingsHref(filters, { page: page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {t("listings.list.prev")}
            </Link>
          ) : (
            <Button variant="outline" size="sm" disabled>
              {t("listings.list.prev")}
            </Button>
          )}
          {page < pageCount ? (
            <Link href={buildListingsHref(filters, { page: page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {t("listings.list.next")}
            </Link>
          ) : (
            <Button variant="outline" size="sm" disabled>
              {t("listings.list.next")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
