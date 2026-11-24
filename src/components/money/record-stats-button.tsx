"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recordShopStatsAction } from "@/app/(dashboard)/shop-stats-actions";
import { useT } from "@/lib/i18n/client";

export function RecordStatsButton() {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await recordShopStatsAction();
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success(t("shopStats.recorded"));
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
      {t("shopStats.recordNow")}
    </Button>
  );
}
