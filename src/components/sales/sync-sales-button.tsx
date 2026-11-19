"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { syncSalesAction } from "@/app/(dashboard)/satislar/actions";

export function SyncSalesButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await syncSalesAction();
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success(`Satışlar senkronlandı: ${res.data.newReceipts} yeni sipariş (${res.data.receipts} okundu).`);
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
      Satışları senkron et
    </Button>
  );
}
