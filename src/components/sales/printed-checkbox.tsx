"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { setPrintedAction } from "@/app/(dashboard)/satislar/actions";

/** Yerel "Basıldı" işareti (Etsy'ye gönderilmez). */
export function PrintedCheckbox({ transactionId, printed }: { transactionId: string; printed: boolean }) {
  const router = useRouter();
  const [checked, setChecked] = useState(printed);
  const [pending, start] = useTransition();
  return (
    <Checkbox
      aria-label="Basıldı"
      checked={checked}
      disabled={pending}
      onCheckedChange={(next) => {
        const value = next === true;
        setChecked(value);
        start(async () => {
          const res = await setPrintedAction({ ids: [transactionId], printed: value });
          if (!res.ok) {
            setChecked(!value);
            toast.error(res.error);
            return;
          }
          router.refresh();
        });
      }}
    />
  );
}
