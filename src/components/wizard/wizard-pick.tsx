"use client";

import Link from "@/components/ui/navigation-link";
import { useMemo, useState } from "react";
import { FolderOpen, ImageOff, Search, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { buildWizardHref } from "@/lib/wizard/state";

export type PickSectionView = {
  id: string;
  name: string;
  code: string;
  ready: number;
  unlisted: number;
  unlistedIds: string[];
  previewSkuIds: string[];
};

/**
 * 1. adim: Drive'a yuklenmis tasarimlarin bolumleri. Bolume tiklayinca Mockup adimi o bolumle acilir ve henuz ilani olmayan
 * tasarimlar on secili gelir. "Sifirdan tasarim at" yeni tasarim yukleme ekranini acar.
 */
export function WizardPick({ sections, driveConnected }: { sections: PickSectionView[]; driveConnected: boolean }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [onlyUnlisted, setOnlyUnlisted] = useState(false);
  const shown = useMemo(() => {
    const s = q.trim().toLocaleLowerCase("tr");
    return sections.filter((x) => (!s || `${x.name} ${x.code}`.toLocaleLowerCase("tr").includes(s)) && (!onlyUnlisted || x.unlisted > 0));
  }, [sections, q, onlyUnlisted]);
  const withDesigns = sections.filter((s) => s.ready > 0).length;
  const totalUnlisted = sections.reduce((a, s) => a + s.unlisted, 0);

  return (
    <div className="space-y-4" data-testid="wizard-pick">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="w-64 pl-8" value={q} placeholder={t("gen.search")} aria-label={t("gen.search")} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button
          type="button"
          aria-pressed={onlyUnlisted}
          onClick={() => setOnlyUnlisted((v) => !v)}
          className={cn("rounded-full border px-3 py-1 text-xs font-medium", onlyUnlisted ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
        >
          {t("gen.onlyUnlisted", { count: totalUnlisted })}
        </button>
        <span className="text-xs text-muted-foreground">{t("gen.summary", { sections: withDesigns, unlisted: totalUnlisted })}</span>
        <Link href={buildWizardHref({ step: "upload" })} className={cn(buttonVariants({ variant: "outline" }), "ml-auto")} data-testid="wizard-upload-new">
          <Upload /> {t("gen.uploadNew")}
        </Link>
      </div>

      {!driveConnected && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{t("gen.driveMissing")}</p>}

      {sections.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 py-8 text-sm">
            <p className="font-medium">{t("gen.noSections")}</p>
            <Link href={buildWizardHref({ step: "upload" })} className={buttonVariants()}>
              <Upload /> {t("gen.uploadNew")}
            </Link>
          </CardContent>
        </Card>
      ) : shown.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("gen.noMatch")}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {shown.map((s) => {
            const empty = s.ready === 0;
            const href = buildWizardHref({ step: "mockup", section: s.id, skus: s.unlistedIds });
            return (
              <li key={s.id}>
                <Link
                  href={empty ? buildWizardHref({ step: "upload", section: s.id }) : href}
                  className={cn("block h-full rounded-xl border bg-card transition-colors hover:bg-muted/40 focus-visible:outline-2", empty && "opacity-70")}
                  data-testid={`pick-section-${s.code}`}
                >
                  <div className="grid h-28 grid-cols-4 gap-0.5 overflow-hidden rounded-t-xl bg-muted">
                    {s.previewSkuIds.length === 0 ? (
                      <div className="col-span-4 flex items-center justify-center text-muted-foreground">
                        <ImageOff className="size-6" />
                      </div>
                    ) : (
                      s.previewSkuIds.map((id) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={id} src={`/api/drive/thumbnail/sku/${id}?size=200`} alt="" loading="lazy" className="h-28 w-full object-contain p-1" />
                      ))
                    )}
                  </div>
                  <div className="space-y-2 p-3">
                    <p className="flex items-center gap-2 font-medium">
                      <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 truncate">{s.name}</span>
                      <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">{s.code}</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{t("gen.ready", { count: s.ready })}</Badge>
                      {s.unlisted > 0 ? <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400">{t("gen.unlisted", { count: s.unlisted })}</Badge> : s.ready > 0 && <Badge variant="outline">{t("gen.allListed")}</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{empty ? t("gen.emptySection") : s.unlisted > 0 ? t("gen.openUnlisted") : t("gen.openAll")}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
