import { Suspense } from "react";
import { connection } from "next/server";
import { CleanPanel } from "@/components/studio/clean-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { listSections } from "@/lib/repositories/sections";
import { configuredBgProviders } from "@/lib/studio/bg-providers";
import { listImages } from "@/lib/studio/service";

export const maxDuration = 300;

async function Content() {
  await connection();
  await requireSession();
  const [{ t }, images, sections] = await Promise.all([getT(), listImages({ take: 400 }), listSections()]);
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.clean")}</h1>
        <p className="max-w-3xl text-muted-foreground">{t("studio.clean.subtitle")}</p>
      </div>
      <CleanPanel
        images={images.filter((i) => i.status !== "failed")}
        sections={sections.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.name, code: s.code }))}
        providers={configuredBgProviders()}
      />
    </>
  );
}

export default function CleanPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content />
      </Suspense>
    </div>
  );
}
