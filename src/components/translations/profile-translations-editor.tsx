"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useMemo, useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TagInput } from "@/components/listings/tag-input";
import { Section } from "@/components/profiles/form-parts";
import { TemplateCodeChips, TemplatePreview } from "@/components/templates/template-help";
import { saveProfileTranslationAction } from "@/app/(dashboard)/profiles/translation-actions";
import { validateDescription, validateTag } from "@/lib/etsy/limits";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { resolveTemplate, unknownCodeWarning, type TemplateContext } from "@/lib/templates/listing-template";
import { cn } from "@/lib/utils";

export type ProfileTemplateDraft = { title: string; description: string; tags: string[] };
export type ProfileLanguage = { language: "de" | "tr"; supported: boolean; template: ProfileTemplateDraft | null };

const EMPTY: ProfileTemplateDraft = { title: "", description: "", tags: [] };

/**
 * Profil duzenleyici 1. adim ("Urun"): dil sekmeleri. Ingilizce (ana) metin ustteki alanlardir; Almanca ve Turkce icin sablon buradadir.
 * Etsy'nin desteklemedigi diller devre disi gosterilir. Kaydetme bagimsizdir (yalnizca bu dilin sablonu; Etsy'ye hicbir sey gonderilmez).
 */
export function ProfileTranslationsEditor({
  profileId,
  languages,
  sample,
}: {
  profileId: string | null;
  languages: ProfileLanguage[];
  /** Onizleme icin profilin renk/beden degerleri */
  sample: { colors: string[]; sizes: string[]; priceCents: number };
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [active, setActive] = useState<"en" | "de" | "tr">("en");
  const [drafts, setDrafts] = useState<Record<string, ProfileTemplateDraft>>(() => Object.fromEntries(languages.map((l) => [l.language, l.template ?? EMPTY])));
  const langName = (code: string) => t(`trans.languages.${code}` as TranslationKey);

  const lang = languages.find((l) => l.language === active);
  const draft = lang ? (drafts[lang.language] ?? EMPTY) : EMPTY;
  const setDraft = (patch: Partial<ProfileTemplateDraft>) => lang && setDrafts((d) => ({ ...d, [lang.language]: { ...(d[lang.language] ?? EMPTY), ...patch } }));

  const preview = useMemo(() => {
    const ctx: TemplateContext = {
      title: "Sample Title",
      sku: "ABC-0001",
      section: "Halloween",
      designs: 3,
      colors: sample.colors,
      sizes: sample.sizes,
      variations: [
        { name: "Size", values: sample.sizes },
        { name: "Color", values: sample.colors },
      ],
      priceCents: sample.priceCents,
      minPriceCents: sample.priceCents,
    };
    const titleRes = draft.title.trim() ? resolveTemplate(draft.title, { ...ctx, title: "" }) : null;
    const desc = resolveTemplate(draft.description, { ...ctx, title: titleRes?.text ?? ctx.title });
    const limit = draft.description.trim() ? validateDescription(desc.text) : null;
    return {
      title: titleRes?.text ?? "",
      description: desc.text,
      errors: limit ? [limit] : [],
      warnings: [...new Set([...(titleRes?.unknown ?? []), ...desc.unknown])].map(unknownCodeWarning),
    };
  }, [draft.title, draft.description, sample]);

  function save() {
    if (!lang || !profileId) return;
    startTransition(async () => {
      const res = await saveProfileTranslationAction(profileId, lang.language, draft);
      if (res.ok) {
        toast.success(t("trans.profile.saved"));
        router.refresh();
      } else toast.error(res.error || t("trans.failed"));
    });
  }

  const tabs: { id: "en" | "de" | "tr"; supported: boolean }[] = [{ id: "en", supported: true }, ...languages.map((l) => ({ id: l.language, supported: l.supported }))];

  return (
    <Section id="ceviri-sablonlari" title={t("trans.profile.title")} description={t("trans.profile.description")}>
      <div role="tablist" aria-label={t("trans.profile.title")} className="flex flex-wrap gap-1.5" data-testid="profile-translation-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === active}
            disabled={!tab.supported}
            title={tab.supported ? undefined : t("trans.unsupported")}
            onClick={() => setActive(tab.id)}
            data-testid={`profile-translation-tab-${tab.id}`}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors",
              tab.id === active ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted",
              !tab.supported && "cursor-not-allowed opacity-50 hover:bg-transparent",
            )}
          >
            {tab.id === "en" ? t("trans.profile.tabEn") : langName(tab.id)}
            {!tab.supported && (
              <Badge variant="outline" className="text-[10px]">
                {t("trans.unsupportedBadge")}
              </Badge>
            )}
          </button>
        ))}
      </div>
      {tabs.some((x) => !x.supported) && (
        <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground" data-testid="profile-translation-unsupported-note">
          {tabs
            .filter((x) => !x.supported)
            .map((x) => langName(x.id))
            .join(", ")}
          : {t("trans.unsupported")}
        </p>
      )}

      {active === "en" || !lang ? (
        <p className="text-sm text-muted-foreground">{t("trans.profile.enNote")}</p>
      ) : !profileId ? (
        <p className="text-sm text-muted-foreground">{t("trans.profile.saveFirst")}</p>
      ) : (
        <div className="space-y-4" role="tabpanel" data-testid={`profile-translation-panel-${lang.language}`}>
          <div className="space-y-1.5">
            <Label htmlFor={`ptr-title-${lang.language}`}>{t("trans.profile.titleTemplate")}</Label>
            <Input id={`ptr-title-${lang.language}`} value={draft.title} maxLength={400} onChange={(e) => setDraft({ title: e.target.value })} />
            <p className="text-xs text-muted-foreground">{t("trans.profile.titleTemplateHint")}</p>
            <TemplateCodeChips targetId={`ptr-title-${lang.language}`} value={draft.title} onChange={(v) => setDraft({ title: v })} exclude={["title"]} />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor={`ptr-desc-${lang.language}`}>{t("trans.profile.descriptionTemplate")}</Label>
                <span className={cn("text-xs tabular-nums", draft.description.length > 13000 ? "text-destructive" : "text-muted-foreground")}>{draft.description.length}/13000</span>
              </div>
              <Textarea id={`ptr-desc-${lang.language}`} className="min-h-56" value={draft.description} onChange={(e) => setDraft({ description: e.target.value })} />
              <TemplateCodeChips targetId={`ptr-desc-${lang.language}`} value={draft.description} onChange={(v) => setDraft({ description: v })} />
            </div>
            <div className="space-y-1.5">
              <Label>{t("trans.profile.preview")}</Label>
              <TemplatePreview
                label={preview.title ? `${t("trans.titleLabel")}: ${preview.title}` : t("trans.descriptionLabel")}
                text={draft.description.trim() ? preview.description : t("trans.profile.empty")}
                errors={preview.errors}
                warnings={preview.warnings}
                testId={`profile-translation-preview-${lang.language}`}
                tall
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`ptr-tags-${lang.language}`}>{t("trans.profile.tagsTemplate")}</Label>
            <TagInput id={`ptr-tags-${lang.language}`} value={draft.tags} onChange={(tags) => setDraft({ tags })} max={13} noun="tag" validate={validateTag} placeholder={t("trans.tagsPlaceholder")} />
          </div>
          <Button type="button" busy={pending} disabled={pending} onClick={save}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />} {t("trans.profile.save")}
          </Button>
        </div>
      )}
    </Section>
  );
}
