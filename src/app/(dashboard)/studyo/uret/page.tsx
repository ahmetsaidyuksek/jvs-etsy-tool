import { Suspense } from "react";
import { connection } from "next/server";
import { GeneratePanel } from "@/components/studio/generate-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getConnectionInfo } from "@/lib/drive/connection";
import { getT } from "@/lib/i18n/server";
import { isGeminiConfigured } from "@/lib/studio/gemini";
import { getStudioSettings, listImages, listPrompts, spentUsd } from "@/lib/studio/service";

// Gorsel uretimi (ozellikle 4K) uzun surebilir; her istek tek gorsel uretir.
export const maxDuration = 300;
type SearchParams = Record<string, string | string[] | undefined>;

async function Content({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const raw = Array.isArray(sp.prompts) ? sp.prompts.join(",") : (sp.prompts ?? "");
  const pre = raw.split(",").filter((x) => /^[A-Za-z0-9_-]{1,64}$/.test(x)).slice(0, 100);
  const [{ t }, prompts, images, settings, drive, spent] = await Promise.all([getT(), listPrompts(), listImages({ take: 120 }), getStudioSettings(), getConnectionInfo(), spentUsd(30)]);
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.generate")}</h1>
        <p className="max-w-3xl text-muted-foreground">{t("studio.gen.subtitle")}</p>
      </div>
      <GeneratePanel prompts={prompts} images={images} settings={settings} configured={isGeminiConfigured()} driveConnected={drive !== null} preselected={pre} spent={spent} />
    </>
  );
}

export default function GeneratePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
