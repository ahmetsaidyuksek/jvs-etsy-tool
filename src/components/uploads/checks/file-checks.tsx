"use client";

import { AlertTriangle, Ban, Copy, Loader2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import type { CheckIssue } from "@/lib/uploads/checks/quality";
import type { DupInfo, FileCheckState } from "@/lib/uploads/checks/state";
import type { TrimRect } from "@/lib/uploads/checks/pixels";

const SHORT: Record<CheckIssue["code"], TranslationKey> = {
  resolution: "upload.checks.short.resolution",
  "no-alpha": "upload.checks.short.noAlpha",
  jpeg: "upload.checks.short.jpeg",
  large: "upload.checks.short.large",
  "too-large": "upload.checks.short.tooLarge",
  empty: "upload.checks.short.empty",
  "analysis-failed": "upload.checks.short.analysisFailed",
};

/** Bir dosyanın yanındaki kontrol rozetleri, kırpma seçeneği ve tekrar uyarısı. */
export function FileChecks({
  check,
  issues,
  trim,
  trimOn,
  onTrim,
  dup,
  onAllowDup,
  onSkipDup,
}: {
  check: FileCheckState | undefined;
  issues: CheckIssue[];
  trim: TrimRect | null;
  trimOn: boolean;
  onTrim: (on: boolean) => void;
  dup: DupInfo | undefined;
  onAllowDup: () => void;
  onSkipDup: () => void;
}) {
  const t = useT();
  return (
    <>
      {(!check || check.state === "analyzing") && (
        <span className="inline-flex items-center gap-1 text-muted-foreground" data-testid="check-analyzing">
          <Loader2 className="size-3 animate-spin" /> {t("upload.checks.analyzing")}
        </span>
      )}
      {check?.state === "done" && (
        <span className="tabular-nums text-muted-foreground" title={t("upload.checks.sizeTitle")}>
          {check.a.width}×{check.a.height}
        </span>
      )}
      {issues.map((i) => (
        <Badge
          key={i.code}
          variant={i.level === "block" ? "destructive" : "outline"}
          className={i.level === "warn" ? "border-amber-500/50 bg-amber-500/10 font-normal text-amber-700 dark:text-amber-400" : "font-normal"}
          title={i.message}
          data-testid={`issue-${i.code}`}
        >
          {i.level === "block" ? <Ban /> : <AlertTriangle />}
          {t(SHORT[i.code])}
        </Badge>
      ))}
      {trim && check?.state === "done" && (
        <label className="inline-flex items-center gap-1.5" title={t("upload.checks.trimTitle")}>
          <Checkbox checked={trimOn} onCheckedChange={(v) => onTrim(v === true)} aria-label={t("upload.checks.trim")} />
          <span>{t("upload.checks.trim")}</span>
          <span className="tabular-nums text-muted-foreground">
            {check.a.width}×{check.a.height} → {trim.width}×{trim.height}
          </span>
        </label>
      )}
      {dup && (
        <span className="flex basis-full flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1" data-testid="dup-warning">
          <Copy className="size-3.5 text-amber-600" />
          <span>{t(dup.kind === "known" ? "upload.checks.dupKnown" : "upload.checks.dupBatch", { text: dup.text })}</span>
          <Button type="button" size="xs" variant="outline" onClick={onAllowDup}>
            {t("upload.checks.uploadAnyway")}
          </Button>
          <Button type="button" size="xs" variant="outline" onClick={onSkipDup}>
            {t("upload.checks.skip")}
          </Button>
        </span>
      )}
    </>
  );
}

/** "Otomatik" ton önerisi etiketi. */
export function AutoToneBadge({ confidence }: { confidence: "high" | "low" }) {
  const t = useT();
  return (
    <Badge
      variant="outline"
      className="font-normal text-muted-foreground"
      title={t(confidence === "high" ? "upload.checks.autoHigh" : "upload.checks.autoLow")}
      data-testid="auto-tone"
    >
      <Sparkles /> {t("upload.checks.auto")}{confidence === "low" ? ` ${t("upload.checks.lowConfidence")}` : ""}
    </Badge>
  );
}

/** Üst özet çubuğu: "3 uyarı · 1 engel · 2 tekrar". */
export function ChecksSummary({ warn, block, dup, analyzing }: { warn: number; block: number; dup: number; analyzing: number }) {
  const t = useT();
  if (warn + block + dup + analyzing === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="checks-summary">
      {analyzing > 0 && (
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> {t("upload.checks.analyzingN", { count: analyzing })}
        </span>
      )}
      {warn > 0 && <span className="text-amber-700 dark:text-amber-400">{t("upload.checks.warnN", { count: warn })}</span>}
      {block > 0 && <span className="font-medium text-destructive">{t("upload.checks.blockN", { count: block })}</span>}
      {dup > 0 && <span className="text-amber-700 dark:text-amber-400">{t("upload.checks.dupN", { count: dup })}</span>}
    </p>
  );
}
