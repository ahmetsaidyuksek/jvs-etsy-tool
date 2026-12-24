"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { saveMockupBadgesAction } from "./actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ListTable } from "@/components/ui/list-table";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import { BADGE_POSITIONS, BADGE_THEMES, MAX_BADGE_TEXT, MAX_BADGE_TEXTS, drawBadges, type MockupBadges } from "@/lib/mockups/badges";

/** Mockup etiketleri: uretilen mockup'larin ustune renk adi ve sabit yazilar ("Made in USA", "Fast Shipping"). */
export function BadgesCard({ initial }: { initial: MockupBadges }) {
  const t = useT();
  const [b, setB] = useState<MockupBadges>(initial);
  const [pending, start] = useTransition();
  const canvas = useRef<HTMLCanvasElement>(null);
  const set = <K extends keyof MockupBadges>(k: K, v: MockupBadges[K]) => setB((x) => ({ ...x, [k]: v }));
  const dirty = JSON.stringify(b) !== JSON.stringify(initial);

  // Onizleme: tisort renginde zemin + etiketler (gercek uretimle ayni cizim)
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#cfc6b8";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#e9e2d6";
    ctx.beginPath();
    ctx.roundRect(c.width * 0.25, c.height * 0.15, c.width * 0.5, c.height * 0.7, 24);
    ctx.fill();
    drawBadges(ctx, c.width, c.height, { ...b, enabled: true }, "Pepper");
  }, [b]);

  const positions = BADGE_POSITIONS.map((p) => ({ value: p, label: t(`badges.pos.${p}`) }));
  return (
    <Card data-testid="badges-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          {t("badges.title")}
          <Switch checked={b.enabled} onCheckedChange={(v) => set("enabled", v)} aria-label={t("badges.enabled")} />
        </CardTitle>
        <CardDescription>{t("badges.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={b.showColor} onCheckedChange={(v) => set("showColor", v === true)} /> {t("badges.showColor")}
            </label>
            <div className="space-y-1">
              <Label className="text-xs">{t("badges.colorPosition")}</Label>
              <SingleSelect className="w-40" value={b.colorPosition} onChange={(v) => set("colorPosition", v as MockupBadges["colorPosition"])} options={positions} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>{t("badges.texts")}</Label>
            <ListTable value={b.texts} onChange={(v) => set("texts", v)} max={MAX_BADGE_TEXTS} maxLength={MAX_BADGE_TEXT} presets={["Made in USA", "Fast Shipping", "Printed in USA", "Ships in 1-3 Days", "Unisex Fit", "Free Shipping"]} />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-xs">{t("badges.textsPosition")}</Label>
              <SingleSelect className="w-40" value={b.textsPosition} onChange={(v) => set("textsPosition", v as MockupBadges["textsPosition"])} options={positions} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("badges.theme")}</Label>
              <SingleSelect className="w-32" value={b.theme} onChange={(v) => set("theme", v as MockupBadges["theme"])} options={BADGE_THEMES.map((x) => ({ value: x, label: t(`badges.themes.${x}`) }))} />
            </div>
            {b.theme === "accent" && <input type="color" value={b.accent} onChange={(e) => set("accent", e.target.value)} className="h-8 w-10 cursor-pointer rounded border" aria-label={t("badges.accent")} />}
            <div className="space-y-1">
              <Label className="text-xs">
                {t("badges.size")} %{Math.round(b.scale * 100)}
              </Label>
              <input type="range" min={60} max={160} step={5} value={Math.round(b.scale * 100)} onChange={(e) => set("scale", Number(e.target.value) / 100)} className="h-2 w-40 cursor-pointer accent-primary" />
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              busy={pending} disabled={pending || !dirty}
              onClick={() =>
                start(async () => {
                  const r = await saveMockupBadgesAction(b);
                  if (!r.ok) return void toast.error(r.error);
                  setB(r.data);
                  toast.success(t("badges.saved"));
                })
              }
            >
              {t("badges.save")}
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <canvas ref={canvas} width={640} height={640} className="w-full rounded-lg border" aria-label={t("badges.preview")} />
          <p className="text-xs text-muted-foreground">{b.enabled ? t("badges.preview") : t("badges.off")}</p>
        </div>
      </CardContent>
    </Card>
  );
}
