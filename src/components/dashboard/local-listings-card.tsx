import "server-only";
import Link from "next/link";
import { connection } from "next/server";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/components/dashboard/format";
import { prisma } from "@/lib/db";
import { LISTING_STATES, type ListingState, type SyncStatus } from "@/lib/listing-types";

const SYNC_TILES: { status: SyncStatus; label: string; href: string; className: string }[] = [
  {
    status: "local",
    label: "Gönderilmemiş",
    href: "/listings?sync=local",
    className: "bg-muted text-muted-foreground",
  },
  {
    status: "dirty",
    label: "Değişti",
    href: "/listings?sync=dirty",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  {
    status: "error",
    label: "Hatalı",
    href: "/bulk?filter=error",
    className: "bg-destructive/15 text-destructive",
  },
  {
    status: "synced",
    label: "Senkron",
    href: "/listings?sync=synced",
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
];

const STATE_LABELS: Record<ListingState, string> = {
  draft: "Taslak",
  active: "Aktif",
  inactive: "Pasif",
  sold_out: "Tükendi",
  expired: "Süresi doldu",
};

export async function LocalListingsCard() {
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const [bySync, byState, adsOn] = await Promise.all([
    prisma.listing.groupBy({ by: ["syncStatus"], _count: { _all: true } }),
    prisma.listing.groupBy({ by: ["state"], _count: { _all: true } }),
    prisma.listing.count({ where: { adsEnabled: true } }),
  ]);

  const syncCounts = new Map<string, number>(bySync.map((r) => [r.syncStatus, r._count._all]));
  const stateCounts = new Map<string, number>(byState.map((r) => [r.state, r._count._all]));
  const total = bySync.reduce((sum, r) => sum + r._count._all, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Yerel ilanlar</CardTitle>
        <CardDescription>Veritabanınızda toplam {formatNumber(total)} ilan var.</CardDescription>
        <CardAction>
          <Link href="/bulk" className={buttonVariants({ size: "sm" })}>
            Toplu Düzenle
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {total === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Henüz listeleme yok. Toplu Düzenle ekranından içe aktararak başlayın.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {SYNC_TILES.map((t) => (
                <Link
                  key={t.status}
                  href={t.href}
                  className="flex flex-col gap-2 rounded-lg border p-3 transition-colors hover:bg-muted/50"
                >
                  <span className={`inline-flex w-fit rounded-full px-2 py-0.5 text-xs font-medium ${t.className}`}>
                    {t.label}
                  </span>
                  <span className="text-xl font-semibold tabular-nums">
                    {formatNumber(syncCounts.get(t.status) ?? 0)}
                  </span>
                </Link>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {LISTING_STATES.map((s) => (
                <span key={s} className="tabular-nums">
                  {STATE_LABELS[s]}:{" "}
                  <span className="font-medium text-foreground">{formatNumber(stateCounts.get(s) ?? 0)}</span>
                </span>
              ))}
              <Link href="/listings?ads=on" className="tabular-nums hover:underline">
                Ads açık: <span className="font-medium text-foreground">{formatNumber(adsOn)}</span>
              </Link>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
