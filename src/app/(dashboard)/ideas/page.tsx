import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Lightbulb, Radar } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { INTL_TAGS } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { IDEA_STATUS_DOT, isIdeaStatus } from "@/lib/niche/ideas";
import { cn } from "@/lib/utils";

type IdeaCard = { id: string; keyword: string; seasonKey: string | null; status: string; priority: number; notes: string; createdAt: Date };

/** Tum fikirler (oncelik, sonra en yeni). Yalnizca okur. */
async function loadIdeas(): Promise<IdeaCard[]> {
  return prisma.nicheIdea.findMany({
    orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
    select: { id: true, keyword: true, seasonKey: true, status: true, priority: true, notes: true, createdAt: true },
  });
}

async function IdeasContent() {
  await connection();
  await requireSession();
  const [{ t, locale }, ideas] = await Promise.all([getT(), loadIdeas()]);
  const dtf = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: "medium" });
  if (ideas.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
        <p className="font-medium">{t("ideasPage.emptyTitle")}</p>
        <p className="max-w-xl text-sm text-muted-foreground">{t("ideasPage.emptyHint")}</p>
        <Link href="/niches" className={buttonVariants()}>
          <Radar /> {t("ideasPage.toNiche")}
        </Link>
      </div>
    );
  }
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="ideas-list">
      {ideas.map((i) => (
        <li key={i.id} className="flex flex-col gap-2 rounded-lg border bg-card p-3" data-testid="idea-card">
          <div className="flex items-start gap-2">
            <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", isIdeaStatus(i.status) ? IDEA_STATUS_DOT[i.status] : "bg-zinc-400")} />
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words">{i.keyword}</p>
              <p className="text-xs text-muted-foreground">
                {[i.seasonKey ? t(`seasons.names.${i.seasonKey}` as TranslationKey) : null, isIdeaStatus(i.status) ? t(`niche.ideaStatus.${i.status}` as TranslationKey) : null, dtf.format(i.createdAt)].filter(Boolean).join(" · ")}
              </p>
            </div>
            <Badge variant="outline">P{i.priority}</Badge>
          </div>
          {i.notes && <p className="line-clamp-2 text-xs text-muted-foreground">{i.notes}</p>}
          <div className="mt-auto flex flex-wrap gap-2 pt-1">
            <Link href={`/niches?q=${encodeURIComponent(i.keyword)}`} className={buttonVariants({ size: "xs", variant: "outline" })}>
              <Radar /> {t("ideasPage.actions.niche")}
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}

async function IdeasHeader() {
  const { t } = await getT();
  return (
    <div>
      <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
        <Lightbulb className="size-6" aria-hidden /> {t("ideasPage.title")}
      </h1>
      <p className="max-w-3xl text-muted-foreground">{t("ideasPage.subtitle")}</p>
    </div>
  );
}

export default function IdeasPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <IdeasHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <IdeasContent />
      </Suspense>
    </div>
  );
}
