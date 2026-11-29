import { Suspense } from "react";
import { connection } from "next/server";
import { TemplateList } from "@/components/studio/template-list";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { listTemplates, promptsWithImages } from "@/lib/studio/templates";

// Yeni sablonda yapay zeka yerlesim onerisi (gorsel indirme + Gemini) zaman alabilir
export const maxDuration = 120;
type SearchParams = Record<string, string | string[] | undefined>;

async function Content({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const pre = typeof sp.prompt === "string" ? sp.prompt : null;
  const [{ t }, templates, prompts] = await Promise.all([getT(), listTemplates(), promptsWithImages()]);
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.templates")}</h1>
        <p className="max-w-3xl text-muted-foreground">{t("studio.tpl.subtitle")}</p>
      </div>
      <TemplateList templates={templates} prompts={prompts} preselect={pre} />
    </>
  );
}

export default function TemplatesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
