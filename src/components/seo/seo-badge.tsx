"use client";

import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import type { SeoResult } from "@/lib/seo/score";
import { cn } from "@/lib/utils";

export type SeoSummary = Pick<SeoResult, "score" | "band"> & { suggestions?: SeoResult["suggestions"] };

export const SEO_BAND_CLASS: Record<SeoResult["band"], string> = {
  poor: "bg-destructive/15 text-destructive",
  ok: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  good: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
};

/** SEO puani rozeti (0-100); ipucunda en onemli onerilerin ilk uc tanesi gorunur. */
export function SeoBadge({ result, className }: { result: SeoSummary | undefined; className?: string }) {
  const t = useT();
  if (!result) return null;
  const tips = (result.suggestions ?? []).slice(0, 3).map((s) => `• ${t(`seo.suggestions.${s.key}` as TranslationKey, s.vars)}`);
  return (
    <Badge
      variant="outline"
      className={cn("border-transparent tabular-nums", SEO_BAND_CLASS[result.band], className)}
      title={[t("seo.badgeTitle", { score: result.score }), ...tips].join("\n")}
      data-testid="seo-badge"
    >
      {result.score}
    </Badge>
  );
}
