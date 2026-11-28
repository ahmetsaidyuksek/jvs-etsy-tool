import { connection } from "next/server";
import { Suspense } from "react";
import { TrimTool } from "@/components/imgtrim/trim-tool";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive";
import { getT } from "@/lib/i18n/server";

async function TrimContent() {
  await connection();
  await requireSession();
  const [sections, drive] = await Promise.all([
    prisma.section.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, code: true } }),
    getConnectionInfo(),
  ]);
  return <TrimTool sections={sections} driveConnected={Boolean(drive)} />;
}

async function TrimHeader() {
  const { t } = await getT();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("imgtrim.title")}</h1>
      <p className="text-muted-foreground">{t("imgtrim.subtitle")}</p>
    </div>
  );
}

export default function TrimPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <TrimHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <TrimContent />
      </Suspense>
    </div>
  );
}
