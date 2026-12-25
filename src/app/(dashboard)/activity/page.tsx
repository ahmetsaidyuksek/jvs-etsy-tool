import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import Link from "@/components/ui/navigation-link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AlertTriangle, CircleAlert, Copy, Database, FolderCog, Info, Layers, RefreshCw, Settings, Store, Trash2, Upload, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { viewLabels } from "@/lib/view-labels";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import {
  ACTIVITY_CATEGORIES,
  categoryOf,
  dayLabel,
  formatDetails,
  formatTime,
  groupByDay,
  normalizeFilter,
  RETENTION_DAYS,
  type ActivityCategoryId,
} from "@/lib/activity/model";
import { listActivity } from "@/lib/activity/service";
import { INTL_TAGS } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

const CATEGORY_ICONS: Record<ActivityCategoryId, LucideIcon> = {
  delete: Trash2,
  etsy: Store,
  sync: RefreshCw,
  bulk: Layers,
  upload: Upload,
  copy: Copy,
  edit: FolderCog,
  settings: Settings,
  backup: Database,
};

function href(f: { category: string | null; q: string }, page: number): string {
  const params = new URLSearchParams();
  if (f.category) params.set("category", f.category);
  if (f.q) params.set("q", f.q);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/activity?${qs}` : "/activity";
}

async function ActivityContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  // Veritabani her istekte okunur; "Bugun/Dun" etiketleri derleme aninda sabitlenmemeli.
  await connection();
  await requireOwnerWorkspaceSession();
  const { t, locale } = await getT();
  const intl = INTL_TAGS[locale];
  const filter = normalizeFilter(await searchParams);
  const data = await listActivity(filter);
  const labels = await viewLabels();
  const now = new Date();
  const groups = groupByDay(data.rows);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href({ category: null, q: filter.q }, 1)} className={buttonVariants({ variant: filter.category ? "outline" : "default", size: "sm" })}>
          {t("log.all")}
        </Link>
        {ACTIVITY_CATEGORIES.map((c) => {
          const Icon = CATEGORY_ICONS[c.id];
          return (
            <Link
              key={c.id}
              href={href({ category: c.id, q: filter.q }, 1)}
              className={buttonVariants({ variant: filter.category === c.id ? "default" : "outline", size: "sm" })}
            >
              <Icon className="size-3.5" />
              {t(`log.cat.${c.id}`)}
            </Link>
          );
        })}
      </div>

      <form action="/activity" method="get" className="flex max-w-md gap-2">
        {filter.category ? <input type="hidden" name="category" value={filter.category} /> : null}
        <Input name="q" defaultValue={filter.q} placeholder={t("log.searchPlaceholder")} title={labels.title} aria-label={t("log.searchAria")} />
        <button type="submit" className={buttonVariants({ variant: "secondary" })}>
          {t("log.search")}
        </button>
      </form>

      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t("log.empty")}</p>
      ) : (
        groups.map((g) => (
          <section key={g.day} className="space-y-2">
            <h2 className="text-sm font-semibold text-muted-foreground">{dayLabel(g.day, now, t, intl)}</h2>
            <ul className="divide-y rounded-lg border">
              {g.rows.map((r) => {
                const cat = categoryOf(r.action);
                const Icon = r.level === "error" ? CircleAlert : r.level === "warn" ? AlertTriangle : cat ? CATEGORY_ICONS[cat.id] : Info;
                const rows = formatDetails(r.details, t);
                return (
                  <li key={r.id} className="px-3 py-2.5">
                    <div className="flex items-start gap-3">
                      <Icon className={cn("mt-0.5 size-4 shrink-0", r.level === "error" ? "text-destructive" : r.level === "warn" ? "text-amber-500" : "text-muted-foreground")} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium break-words">{r.label}</span>
                          <span className="text-xs text-muted-foreground">{r.scopeLabel}</span>
                          {cat ? <Badge variant="secondary">{t(`log.cat.${cat.id}`)}</Badge> : null}
                        </div>
                        {rows.length > 0 ? (
                          <details className="mt-1 text-xs text-muted-foreground">
                            <summary className="cursor-pointer select-none">{t("log.details")}</summary>
                            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                              {rows.map((d) => (
                                <div key={d.key} className="contents">
                                  <dt>{d.label}</dt>
                                  <dd className="break-words text-foreground">{d.value}</dd>
                                </div>
                              ))}
                            </dl>
                          </details>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
                        <time dateTime={r.createdAt.toISOString()}>{formatTime(r.createdAt, intl)}</time>
                        {r.href ? (
                          <Link href={r.href} className="text-primary underline-offset-2 hover:underline">
                            {t("log.open")}
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {t("log.count", { total: data.total, page: data.page, pages: data.pageCount })}
        </span>
        <div className="flex gap-2">
          {data.page > 1 ? (
            <Link href={href(filter, data.page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {t("log.prev")}
            </Link>
          ) : null}
          {data.page < data.pageCount ? (
            <Link href={href(filter, data.page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {t("log.next")}
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

async function ActivityHeader() {
  const { t } = await getT();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("log.title")}</h1>
      <p className="text-muted-foreground">{t("log.subtitle", { days: RETENTION_DAYS })}</p>
    </div>
  );
}

function ActivityPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-12 w-64" />}>
        <ActivityHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <ActivityContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

export default function Page(props:ShopPageProps){
  return <ShopPage path="/activity" {...props} owner={()=><ActivityPage {...props}/>}/>;
}
