"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { setListingAdsAction } from "@/app/(dashboard)/listings/actions";

/** Etsy Ads takip anahtari (yalnizca yerel). Iyimser guncelleme; hata olursa geri alinir. */
export function AdsSwitch({ id, initial, size = "sm" }: { id: string; initial: boolean; size?: "sm" | "default" }) {
  const [checked, setChecked] = useState(initial);
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    const prev = checked;
    setChecked(next);
    startTransition(async () => {
      const res = await setListingAdsAction(id, next);
      if (!res.ok) {
        setChecked(prev);
        toast.error(res.error);
      }
    });
  }

  return (
    <Switch
      size={size}
      checked={checked}
      onCheckedChange={(v) => change(v === true)}
      disabled={pending}
      aria-label="Etsy Ads takibi"
    />
  );
}
