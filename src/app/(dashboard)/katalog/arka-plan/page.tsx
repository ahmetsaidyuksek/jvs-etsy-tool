import { connection } from "next/server";
import { Suspense } from "react";
import { BgCleanTool } from "@/components/bgclean/bgclean-tool";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getConnectionInfo } from "@/lib/drive";
import { getT } from "@/lib/i18n/server";

async function BgCleanContent() {
  await connection();
  await requireSession();
  const [sections, drive] = await Promise.all([
    prisma.section.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, code: true } }),
    getConnectionInfo(),
  ]);
  return <BgCleanTool sections={sections} driveConnected={Boolean(drive)} />;
}

async function BgCleanHeader() {
  const { t } = await getT();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("bgclean.title")}</h1>
      <p className="text-muted-foreground">{t("bgclean.subtitle")}</p>
    </div>
  );
}

export default function BgCleanPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <BgCleanHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <BgCleanContent />
      </Suspense>
    </div>
  );
}
