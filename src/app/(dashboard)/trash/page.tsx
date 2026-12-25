import {ShopPage,type ShopPageProps} from "@/app/(accounts)/assigned/shop-page";
import { connection } from "next/server";
import { Suspense } from "react";
import { TrashList } from "@/components/trash/trash-list";
import { Skeleton } from "@/components/ui/skeleton";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { viewLabels } from "@/lib/view-labels";
import { listTrash } from "@/lib/trash/service";

async function TrashContent() {
  // Veritabani her istekte okunur; kalan gun hesabi derleme aninda sabitlenmemeli.
  await connection();
  await requireOwnerWorkspaceSession();
  const [items, labels] = await Promise.all([listTrash(), viewLabels()]);
  return <TrashList readOnly={labels.allShops} items={items.map(item => ({ ...item, scopeLabel: labels.label(item.shopRecordId) }))} />;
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

function TrashPage() {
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

export default function Page(props:ShopPageProps){
  return <ShopPage path="/trash" {...props} owner={()=><TrashPage/>}/>;
}
