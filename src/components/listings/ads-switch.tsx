"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { setListingAdsAction } from "@/app/(dashboard)/listings/actions";
import { useT } from "@/lib/i18n/client";

/** Etsy Ads takip anahtari (yalnizca yerel). Iyimser guncelleme; hata olursa geri alinir. */
export function AdsSwitch({ id, initial, size = "sm" }: { id: string; initial: boolean; size?: "sm" | "default" }) {
  const t = useT();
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
      aria-label={t("lf.ads.track")}
    />
  );
}
