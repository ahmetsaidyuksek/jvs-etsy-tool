import { Suspense } from "react";
import { connection } from "next/server";
import { PromptGenerator } from "@/components/studio/prompt-generator";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { isGeminiConfigured } from "@/lib/studio/gemini";
import { getStudioSettings, listPrompts, listSpecs } from "@/lib/studio/service";
import { listIdeasLite } from "@/lib/niche/service";

export const maxDuration = 120;
type SearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Content({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const [{ t }, prompts, specs, settings, ideas] = await Promise.all([getT(), listPrompts(), listSpecs(), getStudioSettings(), listIdeasLite()]);
  const spec = first(sp.spec);
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.prompts")}</h1>
        <p className="max-w-3xl text-muted-foreground">{t("studio.prompt.subtitle")}</p>
      </div>
      <PromptGenerator
        prompts={prompts}
        ideas={ideas}
        specs={specs}
        configured={isGeminiConfigured()}
        initialKeyword={(first(sp.q) ?? "").slice(0, 120)}
        initialSpecId={spec && specs.some((s) => s.id === spec) ? spec : null}
        textModel={settings.textModel}
      />
    </>
  );
}

export default function PromptPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
