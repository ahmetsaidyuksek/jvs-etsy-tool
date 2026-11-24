import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatNumber, formatUsdCents } from "@/components/dashboard/format";
import { InboxView, StatusPill } from "@/components/inbox/inbox-view";
import { ShopStatsCard } from "@/components/money/shop-stats-card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { buildInbox, inboxTaskTotal } from "@/lib/inbox/model";
import { loadInboxData } from "@/lib/inbox/repository";
import { loadRecentSummary } from "@/lib/sales/queries";

async function Kpis() {
  await connection();
  const [{ t }, { totals, meta }] = await Promise.all([getT(), loadRecentSummary(30)]);
  const items = [
    { label: t("inbox.kpi.orders"), value: formatNumber(totals.orders) },
    { label: t("inbox.kpi.items"), value: formatNumber(totals.items) },
    { label: t("inbox.kpi.revenue"), value: formatUsdCents(totals.revenueCents) },
    { label: t("inbox.kpi.profit"), value: formatUsdCents(totals.profitCents) },
  ];
  return (
    <section aria-label={t("inbox.kpi.title")} className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">
          {t("inbox.kpi.title")}
          {meta.receiptCount === 0 ? ` · ${t("inbox.kpi.none")}` : ""}
        </h2>
        <Link href="/satislar" className="text-sm text-primary hover:underline">
          {t("inbox.kpi.open")}
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map((i) => (
          <div key={i.label} className="space-y-0.5 rounded-lg border bg-card px-3 py-2">
            <p className="text-xs text-muted-foreground">{i.label}</p>
            <p className="text-lg font-semibold tabular-nums">{i.value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

async function InboxContent() {
  // Veritabani her istekte okunur.
  await connection();
  await requireSession();
  const [{ t }, data] = await Promise.all([getT(), loadInboxData()]);
  const categories = buildInbox(data);
  const total = inboxTaskTotal(categories);
  const c = data.connections;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-semibold tracking-tight">{t("inbox.title")}</h1>
            {total > 0 ? <span className="text-sm text-muted-foreground">{t("inbox.openTasks", { count: total })}</span> : null}
          </div>
          <p className="text-sm text-muted-foreground">{t("inbox.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill label={t("inbox.status.etsy")} ok={c.etsyConnected} okLabel={t("inbox.status.connected")} badLabel={t("inbox.status.disconnected")} href="/settings#baglanti" />
          <StatusPill label={t("inbox.status.drive")} ok={c.driveConnected} okLabel={t("inbox.status.connected")} badLabel={t("inbox.status.disconnected")} href="/settings#drive" />
        </div>
      </div>
      <InboxView categories={categories} t={t} />
    </div>
  );
}

function InboxSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80" />
      </div>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6">
      <Suspense fallback={<InboxSkeleton />}>
        <InboxContent />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-24 w-full" />}>
        <Kpis />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-24 w-full" />}>
        <ShopStatsCard />
      </Suspense>
    </div>
  );
}
