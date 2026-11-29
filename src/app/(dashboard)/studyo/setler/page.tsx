import { Suspense } from "react";
import { connection } from "next/server";
import { SpecEditor } from "@/components/studio/spec-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { listSpecs } from "@/lib/studio/service";

async function Content() {
  await connection();
  await requireSession();
  const [{ t }, specs] = await Promise.all([getT(), listSpecs()]);
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.specs")}</h1>
        <p className="max-w-3xl text-muted-foreground">{t("studio.spec.subtitle")}</p>
      </div>
      <SpecEditor specs={specs} />
    </>
  );
}

export default function SpecsPage() {
  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content />
      </Suspense>
    </div>
  );
}
