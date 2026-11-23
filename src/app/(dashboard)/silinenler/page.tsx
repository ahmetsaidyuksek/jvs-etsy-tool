import { connection } from "next/server";
import { Suspense } from "react";
import { TrashList } from "@/components/trash/trash-list";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { listTrash } from "@/lib/trash/service";

async function TrashContent() {
  // Veritabani her istekte okunur; kalan gun hesabi derleme aninda sabitlenmemeli.
  await connection();
  await requireSession();
  const items = await listTrash();
  return <TrashList items={items} />;
}

async function TrashHeader() {
  const { t } = await getT();
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{t("trashUi.page.title")}</h1>
      <p className="text-muted-foreground">{t("trashUi.page.description")}</p>
    </div>
  );
}

export default function TrashPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <Suspense fallback={<Skeleton className="h-14 w-full" />}>
        <TrashHeader />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <TrashContent />
      </Suspense>
    </div>
  );
}
