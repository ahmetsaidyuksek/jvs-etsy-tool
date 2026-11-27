import { connection } from "next/server";
import { Suspense } from "react";
import { VectorTool } from "@/components/vector/vector-tool";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive";
import { getT } from "@/lib/i18n/server";
import { isPremiumConfigured } from "@/lib/vector/vectorizer-ai";

async function VectorContent() {
  await connection();
  await requireSession();
  const [sections, drive] = await Promise.all([
    prisma.section.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, code: true } }),
    getConnectionInfo(),
  ]);
  return <VectorTool sections={sections} premiumEnabled={isPremiumConfigured()} driveConnected={Boolean(drive)} />;
}

async function VectorHeader() {
  const { t } = await getT();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("vector.title")}</h1>
      <p className="text-muted-foreground">{t("vector.subtitle")}</p>
    </div>
  );
}

export default function VectorPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <VectorHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <VectorContent />
      </Suspense>
    </div>
  );
}
