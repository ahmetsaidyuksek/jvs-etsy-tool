import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ImageIcon, Lightbulb, MessageSquareText, Radar, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { INTL_TAGS } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { TranslationKey } from "@/lib/i18n/types";
import { IDEA_STATUS_DOT, isIdeaStatus } from "@/lib/niche/ideas";
import { cn } from "@/lib/utils";

type IdeaCard = {
  id: string;
  keyword: string;
  seasonKey: string | null;
  status: string;
  priority: number;
  notes: string;
  createdAt: Date;
  prompts: { id: string; title: string; prompt: string }[];
  images: string[];
};
type Stage = "new" | "prompt" | "image";

/** Tum fikirler; prompt (DesignPrompt.ideaId) ve gorsel (StudioImage.promptId) sayilariyla. Yalnizca okur. */
async function loadIdeas(): Promise<IdeaCard[]> {
  const [ideas, prompts] = await Promise.all([
    prisma.nicheIdea.findMany({ orderBy: [{ priority: "asc" }, { createdAt: "desc" }] }),
    prisma.designPrompt.findMany({
      where: { ideaId: { not: null }, status: { not: "archived" } },
      select: { id: true, ideaId: true, title: true, prompt: true, images: { where: { status: { not: "failed" } }, select: { id: true }, orderBy: { createdAt: "desc" } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const byIdea = new Map<string, typeof prompts>();
  for (const p of prompts) byIdea.set(p.ideaId!, [...(byIdea.get(p.ideaId!) ?? []), p]);
  return ideas.map((i) => {
    const ps = byIdea.get(i.id) ?? [];
    return {
      id: i.id,
      keyword: i.keyword,
      seasonKey: i.seasonKey,
      status: i.status,
      priority: i.priority,
      notes: i.notes,
      createdAt: i.createdAt,
      prompts: ps.map((p) => ({ id: p.id, title: p.title, prompt: p.prompt })),
      images: ps.flatMap((p) => p.images.map((x) => x.id)),
    };
  });
}

const stageOf = (i: IdeaCard): Stage => (i.images.length ? "image" : i.prompts.length ? "prompt" : "new");

async function IdeasContent() {
  await connection();
  await requireSession();
  const [{ t, locale }, ideas] = await Promise.all([getT(), loadIdeas()]);
  const dtf = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: "medium" });
  const groups: { stage: Stage; icon: typeof Lightbulb; list: IdeaCard[] }[] = [
    { stage: "new", icon: Lightbulb, list: ideas.filter((i) => stageOf(i) === "new") },
    { stage: "prompt", icon: MessageSquareText, list: ideas.filter((i) => stageOf(i) === "prompt") },
    { stage: "image", icon: ImageIcon, list: ideas.filter((i) => stageOf(i) === "image") },
  ];
  if (ideas.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
        <p className="font-medium">{t("ideasPage.emptyTitle")}</p>
        <p className="max-w-xl text-sm text-muted-foreground">{t("ideasPage.emptyHint")}</p>
        <Link href="/nisler" className={buttonVariants()}>
          <Radar /> {t("ideasPage.toNiche")}
        </Link>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {/* Ozet: her asamada kac fikir */}
      <div className="grid gap-3 sm:grid-cols-3" data-testid="ideas-summary">
        {groups.map((g) => (
          <a key={g.stage} href={`#stage-${g.stage}`} className="flex items-center gap-3 rounded-xl border bg-card p-4 hover:bg-muted/50">
            <g.icon className="size-5 text-muted-foreground" />
            <div>
              <p className="text-2xl font-semibold tabular-nums">{g.list.length}</p>
              <p className="text-sm text-muted-foreground">{t(`ideasPage.stages.${g.stage}`)}</p>
            </div>
          </a>
        ))}
      </div>
      {groups.map((g) => (
        <Card key={g.stage} id={`stage-${g.stage}`} className="scroll-mt-20" data-testid={`ideas-stage-${g.stage}`}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <g.icon className="size-4" /> {t(`ideasPage.stages.${g.stage}`)} <span className="text-sm font-normal text-muted-foreground">({g.list.length})</span>
            </CardTitle>
            <CardDescription>{t(`ideasPage.hints.${g.stage}`)}</CardDescription>
          </CardHeader>
          <CardContent>
            {g.list.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("ideasPage.none")}</p>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {g.list.map((i) => (
                  <li key={i.id} className="flex flex-col gap-2 rounded-lg border p-3" data-testid="idea-card">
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
                    {g.stage !== "new" && (
                      <div className="flex flex-wrap gap-1 text-xs">
                        <Badge variant="secondary">{t("ideasPage.promptCount", { count: i.prompts.length })}</Badge>
                        {i.images.length > 0 && <Badge variant="secondary">{t("ideasPage.imageCount", { count: i.images.length })}</Badge>}
                      </div>
                    )}
                    {g.stage === "prompt" && (
                      <ul className="space-y-0.5 text-xs text-muted-foreground">
                        {i.prompts.slice(0, 3).map((p) => (
                          <li key={p.id} className="truncate" title={p.prompt}>
                            • {p.title || p.prompt}
                          </li>
                        ))}
                      </ul>
                    )}
                    {g.stage === "image" && (
                      <div className="grid grid-cols-4 gap-1">
                        {i.images.slice(0, 8).map((id) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={id} src={`/api/studio/thumb/${id}?size=200`} alt="" loading="lazy" className="aspect-square w-full rounded border bg-muted object-contain" />
                        ))}
                      </div>
                    )}
                    <div className="mt-auto flex flex-wrap gap-2 pt-1">
                      <Link href={`/nisler?q=${encodeURIComponent(i.keyword)}`} className={buttonVariants({ size: "xs", variant: "outline" })}>
                        <Radar /> {t("ideasPage.actions.niche")}
                      </Link>
                      <Link href={`/studyo/prompt?q=${encodeURIComponent(i.keyword)}`} className={buttonVariants({ size: "xs", variant: g.stage === "new" ? "default" : "outline" })}>
                        <MessageSquareText /> {t("ideasPage.actions.prompt")}
                      </Link>
                      {i.prompts.length > 0 && (
                        <Link href={`/studyo/uret?prompts=${i.prompts.map((p) => p.id).join(",")}`} className={buttonVariants({ size: "xs", variant: g.stage === "prompt" ? "default" : "outline" })}>
                          <Sparkles /> {t("ideasPage.actions.generate")}
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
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
