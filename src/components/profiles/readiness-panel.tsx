"use client";

import { CheckCircle2, ChevronDown, CircleAlert, CircleDashed } from "lucide-react";
import { isReady, type ReadinessItem } from "@/lib/profiles/readiness";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils";

/** Hazırlık maddesinin çevrilmiş etiketi ve ipucu (anahtara göre; değişkenler maddeden gelir). */
export function readinessText(t: TFunction, item: ReadinessItem): { label: string; hint?: string } {
  const v = item.vars ?? {};
  const P = "profiles.editor.readiness.items" as const;
  if (item.key.startsWith("mockup-")) {
    return { label: t(`${P}.mockupColor.label`, v), hint: t(`${P}.mockupColor.hint`) };
  }
  switch (item.key) {
    case "description":
      return { label: t(`${P}.description.label`), hint: t(`${P}.description.hint`) };
    case "taxonomy":
      return { label: t(`${P}.taxonomy.label`), hint: t(`${P}.taxonomy.hint`) };
    case "variations":
    case "sizes":
    case "colors":
      return { label: t(`${P}.variations.label`), hint: t(`${P}.variations.hint`) };
    case "limit":
      return { label: t(`${P}.limit.label`, v), hint: `${t(`${P}.limit.hint`, v)}${v.note ? ` ${t(`${P}.limit.note`)}` : ""}` };
    case "prices":
      return { label: t(`${P}.prices.label`), hint: t(`${P}.prices.hint`) };
    case "personalization":
      // Geçersizse ilk doğrulama mesajı (öğede) en açıklayıcı olandır.
      return { label: t(`${P}.personalization.label`), hint: item.hint ?? t(`${P}.personalization.hint`) };
    case "shipping":
      return { label: t(`${P}.shipping.label`), hint: t(`${P}.shipping.hint`) };
    case "returns":
      return { label: t(`${P}.returns.label`), hint: t(`${P}.returns.hint`) };
    case "processing":
      return { label: t(`${P}.processing.label`), hint: t(`${P}.processing.hint`) };
    case "tags":
      return { label: Number(v.count) > 0 ? t(`${P}.tags.label`, v) : t(`${P}.tags.labelNone`), hint: t(`${P}.tags.hint`) };
    case "attributes":
      return { label: t(`${P}.attributes.label`, v), hint: t(`${P}.attributes.hint`) };
    case "mockups":
      return { label: t(`${P}.mockups.label`), hint: t(`${P}.mockups.hint`) };
    case "print-areas":
      return {
        label: Number(v.count) > 0 && !v.empty ? t(`${P}.printAreas.labelMissing`, v) : t(`${P}.printAreas.label`),
        hint: v.empty ? t(`${P}.printAreas.hintEmpty`) : t(`${P}.printAreas.hint`),
      };
    case "image-total":
      return { label: t(`${P}.imageTotal.label`, v), hint: v.empty ? t(`${P}.imageTotal.hintEmpty`) : t(`${P}.imageTotal.hint`, v) };
    case "video":
      return { label: item.optional ? t(`${P}.video.labelNone`) : t(`${P}.video.label`), hint: t(`${P}.video.hint`) };
    default:
      return { label: item.label, hint: item.hint };
  }
}

/**
 * "Etsy'ye hazırlık" yan paneli: yeşil = tamam, kırmızı = eksik, gri = öneri.
 * Geniş ekranda sağ sütunda sabit durur; dar ekranda üstte özet çubuğudur ve açılıp kapanır.
 * Eksik maddeye tıklanınca ilgili adıma/alana gidilir.
 */
export function ReadinessPanel({
  items,
  open,
  onOpenChange,
  onJump,
  className,
}: {
  items: ReadinessItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onJump: (key: string) => void;
  className?: string;
}) {
  const t = useT();
  const ready = isReady(items);
  const missing = items.filter((i) => !i.ok && !i.optional).length;
  return (
    <aside id="hazirlik" aria-label={t("profiles.editor.readiness.title")} className={cn("rounded-xl border bg-card text-card-foreground", className)} data-testid="readiness-panel">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-label={t("profiles.editor.readiness.toggle")}
        className="flex w-full items-center gap-2 px-4 py-3 text-left xl:pointer-events-none xl:cursor-default"
      >
        <span className="font-medium">{t("profiles.editor.readiness.title")}</span>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-xs font-medium",
            ready ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-destructive/10 text-destructive",
          )}
          data-testid="readiness-badge"
        >
          {ready ? t("profiles.editor.readiness.ready") : t("profiles.editor.readiness.missing", { count: missing })}
        </span>
        <ChevronDown className={cn("ml-auto size-4 shrink-0 transition-transform xl:hidden", open && "rotate-180")} />
      </button>
      <ul className={cn("space-y-0.5 border-t px-2 py-2", open ? "block" : "hidden xl:block")} data-testid="readiness-list">
        {items.map((i) => {
          const Icon = i.ok ? CheckCircle2 : i.optional ? CircleDashed : CircleAlert;
          const text = readinessText(t, i);
          return (
            <li key={i.key} data-ok={i.ok ? "true" : "false"} data-key={i.key}>
              <button
                type="button"
                onClick={() => onJump(i.key)}
                title={t("profiles.editor.readiness.jump")}
                className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <Icon
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    i.ok ? "text-emerald-600 dark:text-emerald-400" : i.optional ? "text-muted-foreground" : "text-destructive",
                  )}
                />
                <span className="min-w-0">
                  <span className={cn(!i.ok && !i.optional && "font-medium")}>{text.label}</span>
                  {!i.ok && text.hint && <span className="block text-xs text-muted-foreground">{text.hint}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
