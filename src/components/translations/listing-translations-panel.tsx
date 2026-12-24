"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { Languages, Loader2, RefreshCw, Save, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TagInput } from "@/components/listings/tag-input";
import {
  deleteListingTranslationAction,
  regenerateListingTranslationAction,
  saveListingTranslationAction,
} from "@/app/(dashboard)/listings/translation-actions";
import { validateTag } from "@/lib/etsy/limits";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export type TranslationDraft = { title: string; description: string; tags: string[] };
export type LanguageState = {
  language: "de" | "tr";
  /** Etsy bu dili ilan cevirisi olarak kabul ediyor mu? */
  supported: boolean;
  stored: (TranslationDraft & { source: "profile" | "manual"; etsySyncedAt: string | null }) | null;
  /** Profil sablonundan simdi uretilen metin (sablon yoksa null) */
  generated: (TranslationDraft & { titleFromMain: boolean }) | null;
};

const EMPTY: TranslationDraft = { title: "", description: "", tags: [] };

/** Ilan detay sayfasi: dil sekmeleri; profil sablonundan uretilen ya da elle yazilan ceviriler. Yalnizca yerel kayit; Etsy'ye ilan gonderilirken gider. */
export function ListingTranslationsPanel({ listingId, hasProfile, languages }: { listingId: string; hasProfile: boolean; languages: LanguageState[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const firstSupported = languages.find((l) => l.supported)?.language ?? languages[0]?.language;
  const [active, setActive] = useState<LanguageState["language"] | undefined>(firstSupported);
  const [drafts, setDrafts] = useState<Record<string, TranslationDraft>>(() =>
    Object.fromEntries(languages.map((l) => [l.language, l.stored?.source === "manual" ? l.stored : (l.generated ?? l.stored ?? EMPTY)])),
  );

  const lang = languages.find((l) => l.language === active);
  if (!lang) return null;
  const draft = drafts[lang.language] ?? EMPTY;
  const setDraft = (patch: Partial<TranslationDraft>) => setDrafts((d) => ({ ...d, [lang.language]: { ...(d[lang.language] ?? EMPTY), ...patch } }));
  const langName = (code: string) => t(`trans.languages.${code}` as TranslationKey);

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okMessage: string) {
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(okMessage);
        router.refresh();
      } else toast.error(res.error || t("trans.failed"));
    });
  }

  const source = lang.stored?.source ?? null;
  const dateText = lang.stored?.etsySyncedAt ? new Date(lang.stored.etsySyncedAt).toLocaleString("en-US") : null;

  return (
    <Card data-testid="listing-translations">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Languages className="size-4" /> {t("trans.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">{t("trans.description")}</p>
        <p className="text-xs text-muted-foreground">{t("trans.mainLanguage")}</p>

        <div role="tablist" aria-label={t("trans.title")} className="flex flex-wrap gap-1.5">
          {languages.map((l) => (
            <button
              key={l.language}
              type="button"
              role="tab"
              aria-selected={l.language === active}
              disabled={!l.supported}
              title={l.supported ? undefined : t("trans.unsupported")}
              onClick={() => setActive(l.language)}
              data-testid={`translation-tab-${l.language}`}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors",
                l.language === active ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted",
                !l.supported && "cursor-not-allowed opacity-50 hover:bg-transparent",
              )}
            >
              {langName(l.language)}
              <Badge variant="outline" className="text-[10px]">
                {l.supported ? t("trans.supportedBadge") : t("trans.unsupportedBadge")}
              </Badge>
            </button>
          ))}
        </div>
        {languages.some((l) => !l.supported) && (
          <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground" data-testid="translation-unsupported-note">
            {languages
              .filter((l) => !l.supported)
              .map((l) => langName(l.language))
              .join(", ")}
            : {t("trans.unsupported")}
          </p>
        )}

        {lang.supported && (
          <div className="space-y-4" role="tabpanel" data-testid={`translation-panel-${lang.language}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="secondary">{source === "manual" ? t("trans.sourceManual") : source === "profile" ? t("trans.sourceProfile") : t("trans.sourceNone")}</Badge>
              <span>{dateText ? t("trans.syncedAt", { date: dateText }) : t("trans.notSynced")}</span>
            </div>
            {!hasProfile && !lang.stored && <p className="text-xs text-muted-foreground">{t("trans.noProfile")}</p>}
            {hasProfile && !lang.generated && !lang.stored && <p className="text-xs text-amber-700 dark:text-amber-400">{t("trans.noTemplate")}</p>}
            {lang.generated?.titleFromMain && source !== "manual" && <p className="text-xs text-muted-foreground">{t("trans.titleFromMain")}</p>}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor={`tr-title-${lang.language}`}>{t("trans.titleLabel")}</Label>
                <span className={cn("text-xs tabular-nums", draft.title.length > 140 ? "text-destructive" : "text-muted-foreground")}>{draft.title.length}/140</span>
              </div>
              <Input id={`tr-title-${lang.language}`} value={draft.title} onChange={(e) => setDraft({ title: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`tr-desc-${lang.language}`}>{t("trans.descriptionLabel")}</Label>
              <Textarea id={`tr-desc-${lang.language}`} className="min-h-48" value={draft.description} onChange={(e) => setDraft({ description: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`tr-tags-${lang.language}`}>{t("trans.tagsLabel")}</Label>
              <TagInput id={`tr-tags-${lang.language}`} value={draft.tags} onChange={(tags) => setDraft({ tags })} max={13} noun="tag" validate={validateTag} placeholder={t("trans.tagsPlaceholder")} />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" busy={pending} disabled={pending} onClick={() => run(() => saveListingTranslationAction(listingId, lang.language, draft), t("trans.saved"))}>
                {pending ? <Loader2 className="animate-spin" /> : <Save />} {t("trans.save")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={pending || !lang.generated}
                title={!lang.generated ? t("trans.noTemplate") : undefined}
                onClick={() => {
                  if (source === "manual" && !window.confirm(t("trans.regenerateConfirm"))) return;
                  run(async () => {
                    const res = await regenerateListingTranslationAction(listingId, lang.language);
                    if (res.ok && lang.generated) setDrafts((d) => ({ ...d, [lang.language]: { title: lang.generated!.title, description: lang.generated!.description, tags: lang.generated!.tags } }));
                    return res;
                  }, t("trans.regenerated"));
                }}
              >
                <RefreshCw /> {t("trans.regenerate")}
              </Button>
              {lang.stored && (
                <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => deleteListingTranslationAction(listingId, lang.language), t("trans.removed"))}>
                  <Trash2 /> {t("trans.remove")}
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
