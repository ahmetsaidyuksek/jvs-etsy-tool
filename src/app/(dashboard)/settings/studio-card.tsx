"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Receipt, Save } from "lucide-react";
import { saveStudioSettingsAction } from "@/app/(dashboard)/studyo/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import { IMAGE_MODELS, IMAGE_SIZES, TEXT_MODELS, type ImageSize } from "@/lib/studio/pricing";
import { ASPECT_RATIOS } from "@/lib/studio/prompt-core";
import type { StudioSettings } from "@/lib/studio/service";

const CUSTOM = "__custom__";

/** Ayarlar -> Yapay zeka: Gemini anahtar durumu, metin ve gorsel modeli, varsayilan boyut ve oran, arka plan API'leri. */
export function StudioCard({ initial, geminiOn, providers }: { initial: StudioSettings; geminiOn: boolean; providers: string[] }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [s, setS] = useState(initial);
  const textKnown = TEXT_MODELS.some((m) => m.id === s.textModel);
  const imageKnown = IMAGE_MODELS.some((m) => m.id === s.imageModel);
  const [customText, setCustomText] = useState(!textKnown);
  const [customImage, setCustomImage] = useState(!imageKnown);

  const save = () =>
    start(async () => {
      const r = await saveStudioSettingsAction(s);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("st.defaults.saved"));
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {t("studio.settings.title")} <Badge variant={geminiOn ? "default" : "secondary"}>{geminiOn ? t("studio.price.geminiOn") : t("studio.price.geminiOff")}</Badge>
        </CardTitle>
        <CardDescription>{t("studio.settings.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!geminiOn && (
          <ol className="list-inside list-decimal space-y-1 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            <li>{t("studio.settings.step1")}</li>
            <li>{t("studio.settings.step2")}</li>
            <li>{t("studio.settings.step3")}</li>
          </ol>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t("studio.settings.textModel")}</Label>
            <SingleSelect
              value={customText ? CUSTOM : s.textModel}
              onChange={(v) => (v === CUSTOM ? setCustomText(true) : (setCustomText(false), setS((x) => ({ ...x, textModel: v }))))}
              options={[...TEXT_MODELS.map((m) => ({ value: m.id, label: m.id })), { value: CUSTOM, label: t("studio.settings.custom") }]}
            />
            {customText && <Input value={s.textModel} maxLength={80} onChange={(e) => setS((x) => ({ ...x, textModel: e.target.value.trim() }))} />}
          </div>
          <div className="space-y-1.5">
            <Label>{t("studio.settings.imageModel")}</Label>
            <SingleSelect
              value={customImage ? CUSTOM : s.imageModel}
              onChange={(v) => (v === CUSTOM ? setCustomImage(true) : (setCustomImage(false), setS((x) => ({ ...x, imageModel: v }))))}
              options={[...IMAGE_MODELS.map((m) => ({ value: m.id, label: `${m.nickname} — ${m.id}` })), { value: CUSTOM, label: t("studio.settings.custom") }]}
            />
            {customImage && <Input value={s.imageModel} maxLength={80} onChange={(e) => setS((x) => ({ ...x, imageModel: e.target.value.trim() }))} />}
          </div>
          <div className="space-y-1.5">
            <Label>{t("studio.gen.size")}</Label>
            <SingleSelect value={s.imageSize} onChange={(v) => setS((x) => ({ ...x, imageSize: v as ImageSize }))} options={IMAGE_SIZES.map((x) => ({ value: x, label: x }))} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("studio.gen.aspect")}</Label>
            <SingleSelect value={s.aspectRatio} onChange={(v) => setS((x) => ({ ...x, aspectRatio: v }))} options={ASPECT_RATIOS.map((x) => ({ value: x, label: x }))} />
          </div>
        </div>
        <div className="rounded-lg bg-muted/40 p-3 text-sm">
          <p className="font-medium">{t("studio.settings.bgApis")}</p>
          <p className="text-muted-foreground">{providers.length ? t("studio.settings.bgOn", { list: providers.join(", ") }) : t("studio.settings.bgOff")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={pending}>
            <Save /> {t("st.save")}
          </Button>
          <Link href="/studyo/fiyatlar" className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-muted">
            <Receipt className="size-4" /> {t("nav.items.pricing")}
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
