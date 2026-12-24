import { connection } from "next/server";
import { Suspense } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { SectionsManager } from "@/components/sections/sections-manager";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getConnectionInfo } from "@/lib/drive";
import { getConnectionStatus } from "@/lib/etsy";
import { getT } from "@/lib/i18n/server";
import { listSections } from "@/lib/repositories/sections";
import { prisma } from "@/lib/db";

async function SectionsContent() {
  // Veritabani her istekte okunur; derleme aninda sabitlenmemeli.
  await connection();
  const [sections, etsy, drive, categories] = await Promise.all([listSections(), getConnectionStatus(), getConnectionInfo(), prisma.catalogCategory.findMany({ select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] })]);
  return <SectionsManager sections={sections} etsyConnected={etsy.connected} driveConnected={drive !== null} categories={categories} />;
}

async function SectionsHeader() {
  const { t } = await getT();
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("sections.title")}</h1>
        <p className="text-muted-foreground">{t("sections.subtitle")}</p>
      </div>
      <Link href="/sections/calendar" className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="season-calendar-link">
        <CalendarDays className="size-4" />
        {t("seasons.open")}
      </Link>
    </div>
  );
}

export default function SectionsPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <SectionsHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <SectionsContent />
      </Suspense>
    </div>
  );
}
