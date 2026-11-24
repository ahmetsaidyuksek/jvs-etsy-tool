"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { markReviewsSeenAction } from "@/app/(dashboard)/satislar/yorumlar/actions";
import { useT } from "@/lib/i18n/client";

export function SeenButton({ id }: { id: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await markReviewsSeenAction([id]);
          if (!res.ok) toast.error(res.error);
          else router.refresh();
        })
      }
    >
      <Check className="size-3.5" />
      {t("reviews.seen")}
    </Button>
  );
}

export function MarkAllLowSeenButton() {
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
          const res = await markReviewsSeenAction("all-low");
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success(t("reviews.seenDone", { count: res.data.count }));
          router.refresh();
        })
      }
    >
      <Check className="size-4" />
      {t("reviews.markAllSeen")}
    </Button>
  );
}
