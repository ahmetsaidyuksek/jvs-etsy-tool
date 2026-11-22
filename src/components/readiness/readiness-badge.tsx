"use client";

import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";
import type { ReadinessItem } from "@/lib/readiness/check";

/** Ozet: sonuc yalnizca sayilar ve ilk mesajlar icerir (liste/toplu duzenleme icin hafif). */
export type ReadinessSummary = { applicable: boolean; errors: number; warnings: number; items: ReadinessItem[] };

export function readinessTitle(r: ReadinessSummary, t: TFunction): string {
  return r.items.map((i) => `${i.level === "error" ? t("listings.readiness.error") : t("listings.readiness.warning")}: ${i.message}`).join("\n");
}

/** "Hazır" / "N sorun" / "N uyarı" rozeti. Magazadan iceri aktarilan ilanlarda hicbir sey gosterilmez. */
export function ReadinessBadge({ result }: { result: ReadinessSummary | undefined }) {
  const t = useT();
  if (!result || !result.applicable) return null;
  if (result.errors > 0) {
    return (
      <Badge variant="outline" className="border-transparent bg-destructive/15 text-destructive" title={readinessTitle(result, t)}>
        {t("listings.readiness.issues", { count: result.errors })}
      </Badge>
    );
  }
  if (result.warnings > 0) {
    return (
      <Badge variant="outline" className="border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-400" title={readinessTitle(result, t)}>
        {t("listings.readiness.readyWarnings", { count: result.warnings })}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" title={t("listings.readiness.readyTitle")}>
      {t("listings.readiness.ready")}
    </Badge>
  );
}
