"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, ImageOff, SquareDashed, Upload } from "lucide-react";
import { ColorSwatch } from "@/components/brand/color-swatch";
import type { MockupColorRow, MockupColorState } from "@/lib/brand-catalog/mockup-match";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

const ORDER: MockupColorState[] = ["missing", "noBox", "ready"];
const TONE: Record<MockupColorState, string> = {
  ready: "text-emerald-600 dark:text-emerald-400",
  noBox: "text-amber-600 dark:text-amber-400",
  missing: "text-rose-600 dark:text-rose-400",
};
function StateIcon({ state }: { state: MockupColorState }) {
  const cls = cn("size-4 shrink-0", TONE[state]);
  if (state === "ready") return <CheckCircle2 className={cls} />;
  if (state === "noBox") return <SquareDashed className={cls} />;
  return <ImageOff className={cls} />;
}

/**
 * Renk basina bos mockup durumu: Hazir (baski alanli mockup var) / Baski alani yok / Mockup yok.
 * Ust sekmelerle suzulur; eksik satirdan Mockup sablonlarina o renk secili gidilir.
 */
export function MockupStatusTable({ rows, hex = {}, compact = false }: { rows: MockupColorRow[]; hex?: Record<string, string | null>; compact?: boolean }) {
  const t = useT();
  const count = (s: MockupColorState) => rows.filter((r) => r.state === s).length;
  const firstOpen = ORDER.find((s) => count(s) > 0) ?? "ready";
  const [tab, setTab] = useState<MockupColorState | "all">(count("missing") + count("noBox") > 0 ? firstOpen : "all");
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t("ctlg.mock.noColors")}</p>;
  const shown = (tab === "all" ? rows : rows.filter((r) => r.state === tab)).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.colorName.localeCompare(b.colorName));

  return (
    <div className="space-y-2" data-testid="mockup-status-table">
      <div className="flex flex-wrap gap-1" role="tablist">
        {(["all", ...ORDER] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium", tab === k ? "bg-primary text-primary-foreground" : "bg-muted/60 hover:bg-muted")}
            data-testid={`mockup-tab-${k}`}
          >
            {k !== "all" && <StateIcon state={k} />}
            {t(`ctlg.mock.state.${k}`)}
            <span className="tabular-nums opacity-80">{k === "all" ? rows.length : count(k)}</span>
          </button>
        ))}
      </div>
      <div className={cn("overflow-y-auto rounded-lg border", compact ? "max-h-56" : "max-h-96")}>
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/90 text-xs text-muted-foreground backdrop-blur">
            <tr>
              <th className="px-2 py-1.5 text-left font-medium">{t("ctlg.mock.col.color")}</th>
              <th className="px-2 py-1.5 text-left font-medium">{t("ctlg.mock.col.state")}</th>
              <th className="px-2 py-1.5 text-right font-medium">{t("ctlg.mock.col.mockups")}</th>
              <th className="w-0 px-2 py-1.5" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((r) => (
              <tr key={r.colorId} data-state={r.state}>
                <td className="px-2 py-1.5">
                  <span className="inline-flex items-center gap-2">
                    <ColorSwatch name={r.colorName} hex={hex[r.colorId] ?? null} className="size-3.5" />
                    {r.colorName}
                  </span>
                </td>
                <td className={cn("px-2 py-1.5", TONE[r.state])}>
                  <span className="inline-flex items-center gap-1.5">
                    <StateIcon state={r.state} />
                    {t(`ctlg.mock.state.${r.state}`)}
                  </span>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">{r.mockups === 0 ? "—" : `${r.withBox}/${r.mockups}`}</td>
                <td className="px-2 py-1.5 text-right">
                  {r.state !== "ready" && (
                    <Link href={`/bos-mockuplar?color=${encodeURIComponent(r.colorId)}`} className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-primary hover:underline">
                      {r.state === "missing" ? <Upload className="size-3" /> : <SquareDashed className="size-3" />}
                      {t(r.state === "missing" ? "ctlg.mock.action.upload" : "ctlg.mock.action.box")}
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
