"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { syncLedgerAction } from "@/app/(dashboard)/satislar/hesap/actions";
import { syncReviewsAction } from "@/app/(dashboard)/satislar/yorumlar/actions";
import { useT } from "@/lib/i18n/client";

export function SyncLedgerButton() {
  const router = useRouter();
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await syncLedgerAction();
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          const d = res.data;
          if (d.truncated) toast.warning(t("ledger.syncPartial", { added: d.added, done: d.done, total: d.total }));
          else toast.success(t("ledger.syncDone", { added: d.added, read: d.read }));
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
      {t("ledger.syncButton")}
    </Button>
  );
}

export function SyncReviewsButton() {
  const router = useRouter();
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await syncReviewsAction();
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          const d = res.data;
          if (d.truncated) toast.warning(t("reviews.syncPartial", { added: d.added }));
          else toast.success(t("reviews.syncDone", { added: d.added, read: d.read }));
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
      {t("reviews.syncButton")}
    </Button>
  );
}
