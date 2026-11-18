"use client";

import { AlertTriangle, Ban, Copy, Loader2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { CheckIssue } from "@/lib/uploads/checks/quality";
import type { DupInfo, FileCheckState } from "@/lib/uploads/checks/state";
import type { TrimRect } from "@/lib/uploads/checks/pixels";

const SHORT: Record<CheckIssue["code"], string> = {
  resolution: "Düşük çözünürlük",
  "no-alpha": "Şeffaf değil",
  jpeg: "JPEG",
  large: "Çok büyük dosya",
  "too-large": "Dosya sınırı aşıldı",
  empty: "Görsel boş",
  "analysis-failed": "Kontrol yapılamadı",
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
  return (
    <>
      {(!check || check.state === "analyzing") && (
        <span className="inline-flex items-center gap-1 text-muted-foreground" data-testid="check-analyzing">
          <Loader2 className="size-3 animate-spin" /> Kontrol ediliyor
        </span>
      )}
      {check?.state === "done" && (
        <span className="tabular-nums text-muted-foreground" title="Görsel boyutu (piksel)">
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
          {SHORT[i.code]}
        </Badge>
      ))}
      {trim && check?.state === "done" && (
        <label className="inline-flex items-center gap-1.5" title="Görselin çevresindeki şeffaf boşluk, yüklemeden önce tam çözünürlükte kırpılır.">
          <Checkbox checked={trimOn} onCheckedChange={(v) => onTrim(v === true)} aria-label="Boş kenarları kırp" />
          <span>Boş kenarları kırp</span>
          <span className="tabular-nums text-muted-foreground">
            {check.a.width}×{check.a.height} → {trim.width}×{trim.height}
          </span>
        </label>
      )}
      {dup && (
        <span className="flex basis-full flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1" data-testid="dup-warning">
          <Copy className="size-3.5 text-amber-600" />
          <span>{dup.kind === "known" ? `Bu dosya daha önce yüklendi: ${dup.text}` : `Bu yüklemede aynı dosya var: ${dup.text}`}</span>
          <Button type="button" size="xs" variant="outline" onClick={onAllowDup}>
            Yine de yükle
          </Button>
          <Button type="button" size="xs" variant="outline" onClick={onSkipDup}>
            Atla
          </Button>
        </span>
      )}
    </>
  );
}

/** "Otomatik" ton önerisi etiketi. */
export function AutoToneBadge({ confidence }: { confidence: "high" | "low" }) {
  return (
    <Badge
      variant="outline"
      className="font-normal text-muted-foreground"
      title={confidence === "high" ? "Mürekkep tonu görselin renklerinden otomatik önerildi; değiştirebilirsiniz." : "Görselde baskın bir ton bulunamadı (düşük güven): Fark etmez önerildi."}
      data-testid="auto-tone"
    >
      <Sparkles /> otomatik{confidence === "low" ? " (düşük güven)" : ""}
    </Badge>
  );
}

/** Üst özet çubuğu: "3 uyarı · 1 engel · 2 tekrar". */
export function ChecksSummary({ warn, block, dup, analyzing }: { warn: number; block: number; dup: number; analyzing: number }) {
  if (warn + block + dup + analyzing === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="checks-summary">
      {analyzing > 0 && (
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> {analyzing} dosya kontrol ediliyor
        </span>
      )}
      {warn > 0 && <span className="text-amber-700 dark:text-amber-400">{warn} uyarı</span>}
      {block > 0 && <span className="font-medium text-destructive">{block} engel</span>}
      {dup > 0 && <span className="text-amber-700 dark:text-amber-400">{dup} tekrar</span>}
    </p>
  );
}
