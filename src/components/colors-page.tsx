"use client";

import { useState } from "react";
import { toast } from "sonner";
import { createColorAction } from "@/app/(dashboard)/bos-mockuplar/actions";
import { ColorsPanel } from "@/components/mockup-library/colors-panel";
import type { ColorProfileOption, LibraryState, Shade } from "@/lib/mockup-library/types";
import { useT } from "@/lib/i18n/client";

/** Renkler (/renkler): ortak renk listesini yonetir (ekle, yeniden adlandir, renk kodu, ton, sirala, sil). */
export function SharedColors({ initial, profiles }: { initial: LibraryState; profiles: ColorProfileOption[] }) {
  const t = useT();
  const [state, setState] = useState(initial);

  async function addColor(name: string, shade: Shade, hex?: string | null): Promise<string | null> {
    const res = await createColorAction(name, shade, hex);
    if (!res.ok) {
      toast.error(res.error);
      return null;
    }
    setState(res.data);
    toast.success(t("mlib.client.colorAdded", { name }));
    return res.data.colors.find((c) => c.name.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"))?.id ?? null;
  }

  return (
    <div className="space-y-5" data-testid="shared-colors">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.colors")}</h1>
      </div>
      <ColorsPanel colors={state.colors} sort={state.colorSort ?? "manual"} profiles={profiles} onState={setState} onNewColor={addColor} />
    </div>
  );
}
