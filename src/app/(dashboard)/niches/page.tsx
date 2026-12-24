import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CalendarDays, Radar } from "lucide-react";
import { NicheFinder } from "@/components/niche/niche-finder";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { listIdeas, listRecentSearches } from "@/lib/niche/service";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

async function FinderContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  // Veritabani her istekte okunur.
  await connection();
  await requireSession();
  const sp = await searchParams;
  const [ideas, recent] = await Promise.all([listIdeas(), listRecentSearches(40)]);
  const tab = one(sp.tab);
  const q = one(sp.q)?.slice(0, 120) ?? null;
  const id = one(sp.id)?.slice(0, 64) ?? null;
  return <NicheFinder ideas={ideas} recent={recent} initial={{ q, id, tab: tab === "ideas" || tab === "recent" || tab === "trends" || tab === "bar" || tab === "news" ? tab : "search" }} />;
}

async function FinderHeader() {
  const { t } = await getT();
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Radar className="size-6" aria-hidden />
          {t("niche.title")}
        </h1>
        <p className="max-w-3xl text-muted-foreground">{t("niche.subtitle")}</p>
      </div>
      <Link href="/sections/calendar" className={buttonVariants({ variant: "outline", size: "sm" })}>
        <CalendarDays className="size-4" />
        {t("niche.openCalendar")}
      </Link>
    </div>
  );
}

export default function NicheFinderPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <FinderHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <FinderContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
