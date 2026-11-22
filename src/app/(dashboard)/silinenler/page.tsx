import { connection } from "next/server";
import { Suspense } from "react";
import { TrashList } from "@/components/trash/trash-list";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth";
import { listTrash } from "@/lib/trash/service";

async function TrashContent() {
  // Veritabani her istekte okunur; kalan gun hesabi derleme aninda sabitlenmemeli.
  await connection();
  await requireSession();
  const items = await listTrash();
  return <TrashList items={items} />;
}

export default function TrashPage() {
  return (
    <div className="mx-auto w-full max-w-[1800px] space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Silinenler</h1>
        <p className="text-muted-foreground">
          Uygulamadan sildiğiniz her şey 30 gün burada kalır ve tek tıkla geri yüklenir. Süre dolunca otomatik olarak kalıcı silinir.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <TrashContent />
      </Suspense>
    </div>
  );
}
