"use client";

import { CheckCircle2, Lightbulb } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import type { SeoResult } from "@/lib/seo/score";
import { cn } from "@/lib/utils";
import { SEO_BAND_CLASS } from "./seo-badge";

/** Ilan detay sayfasi: SEO puani, olcut cubuklari ve oneriler. */
export function SeoPanel({ result, imported }: { result: SeoResult; imported: boolean }) {
  const t = useT();
  return (
    <Card data-testid="seo-panel">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {t("seo.panelTitle")}
          <span className={cn("rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums", SEO_BAND_CLASS[result.band])}>
            {result.score}/100 · {t(`seo.bands.${result.band}` as TranslationKey)}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">{t("seo.panelHint")}</p>
        {imported && <p className="text-xs text-muted-foreground">{t("seo.importedNote")}</p>}
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={result.score} aria-valuemin={0} aria-valuemax={100}>
          <div className={cn("h-full rounded-full", result.band === "good" ? "bg-emerald-500" : result.band === "ok" ? "bg-amber-500" : "bg-destructive")} style={{ width: `${result.score}%` }} />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-medium">{t("seo.suggestionsTitle")}</h3>
          {result.suggestions.length === 0 ? (
            <p className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
              {t("seo.noSuggestions")}
            </p>
          ) : (
            <ul className="space-y-1.5" data-testid="seo-suggestions">
              {result.suggestions.map((s) => (
                <li key={s.key} className="flex items-start gap-2 text-sm">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{t(`seo.suggestions.${s.key}` as TranslationKey, s.vars)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
