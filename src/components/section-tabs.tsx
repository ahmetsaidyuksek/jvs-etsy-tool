"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { hashToId, nextTabIndex, pickInitialTab, resolveTabFromHash } from "@/lib/section-tabs/resolve";

export type SectionTabBadgeTone = "default" | "error" | "success" | "warn";

export type SectionTabDef = {
  /** Sekme kimligi; URL hash'i (#id) olarak kullanilir */
  id: string;
  label: string;
  /** Etiketin yanindaki sayi/rozet (hata sayisi, adet...). null/undefined/0 gizlenir. */
  badge?: string | number | null;
  badgeTone?: SectionTabBadgeTone;
  icon?: ReactNode;
  /** Bu sekmenin icindeki eleman id'leri (ör. "fiyat"); hash bunlardan birine esitse sekme acilir ve eleman gorunume kaydirilir */
  anchors?: readonly string[];
  content: ReactNode;
};

const TONES: Record<SectionTabBadgeTone, string> = {
  default: "bg-muted text-muted-foreground",
  error: "bg-destructive text-white",
  success: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-400",
  warn: "bg-amber-500/20 text-amber-700 dark:text-amber-400",
};

/**
 * Ust sekme cubugu + tek seferde bir panel. Kapali paneller DOM'da kalir (hidden), boylece form durumu korunur.
 * Aktif sekme URL hash'inde tutulur; hash bir sekme id'sine ya da sekme icindeki eleman id'sine (anchors / DOM) esitse o sekme acilir.
 * `active` + `onActiveChange` verilirse sekme disaridan da kontrol edilir (ör. hata varsa ilk hatali sekmeye gecis).
 * Tek sekme varsa cubuk gosterilmez.
 */
export function SectionTabs({
  tabs,
  defaultTab,
  active,
  onActiveChange,
  ariaLabel,
  className,
}: {
  tabs: readonly SectionTabDef[];
  defaultTab?: string;
  active?: string;
  onActiveChange?: (id: string) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const t = useT();
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const tabsRef = useRef(tabs);
  const [internal, setInternal] = useState<string>(() => (defaultTab && tabs.some((t) => t.id === defaultTab) ? defaultTab : (tabs[0]?.id ?? "")));
  const requested = active ?? internal;
  const current = tabs.some((t) => t.id === requested) ? requested : (tabs[0]?.id ?? "");

  const onChangeRef = useRef(onActiveChange);
  useEffect(() => {
    tabsRef.current = tabs;
    onChangeRef.current = onActiveChange;
  });
  const select = useCallback((id: string) => {
    setInternal(id);
    onChangeRef.current?.(id);
  }, []);

  // Hash -> sekme (ilk yukleme, hashchange, geri/ileri).
  useEffect(() => {
    const apply = (initial: boolean) => {
      const hash = window.location.hash;
      const elId = hashToId(hash);
      let target = resolveTabFromHash(hash, tabsRef.current);
      if (!target && elId) {
        const owner = document.getElementById(elId)?.closest<HTMLElement>("[data-tabs-owner]");
        if (owner?.dataset.tabsOwner === uid) target = owner.dataset.tabId ?? null;
      }
      if (!target) {
        if (initial) {
          const fallback = pickInitialTab("", tabsRef.current, defaultTab);
          if (fallback) select(fallback);
        }
        return;
      }
      select(target);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const el = elId ? document.getElementById(elId) : null;
          if (el) el.scrollIntoView({ block: "start" });
        }),
      );
    };
    apply(true);
    const onHash = () => apply(false);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("popstate", onHash);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // Sekme -> hash (kullanici ya da ust bilesen degistirdiginde; replaceState ile gecmis sismez).
  const prev = useRef(current);
  useEffect(() => {
    if (prev.current === current) return;
    prev.current = current;
    if (!current || resolveTabFromHash(window.location.hash, tabsRef.current) === current) return;
    try {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${current}`);
    } catch {
      // yok say
    }
    buttons.current.get(current)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const top = rootRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 56) rootRef.current?.scrollIntoView({ block: "start" });
  }, [current]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const idx = tabs.findIndex((t) => t.id === current);
    const next = nextTabIndex(tabs.length, idx, e.key);
    if (next == null) return;
    e.preventDefault();
    const id = tabs[next].id;
    select(id);
    buttons.current.get(id)?.focus();
  }

  if (tabs.length <= 1) return <div className={className}>{tabs[0]?.content}</div>;

  return (
    <div ref={rootRef} className={cn("min-w-0 scroll-mt-14", className)}>
      <div
        role="tablist"
        aria-label={ariaLabel ?? t("lf.sections.aria")}
        onKeyDown={onKeyDown}
        data-testid="section-tabs"
        className="sticky top-14 z-10 mb-4 flex max-w-full flex-wrap gap-1 rounded-lg border bg-background/90 p-1 backdrop-blur"
      >
        {tabs.map((t) => {
          const selected = t.id === current;
          const badge = t.badge === 0 || t.badge === "" || t.badge == null ? null : t.badge;
          return (
            <button
              key={t.id}
              ref={(el) => {
                if (el) buttons.current.set(t.id, el);
                else buttons.current.delete(t.id);
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`${uid}-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              data-tab={t.id}
              onClick={() => select(t.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                selected ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {t.icon && <span aria-hidden className="inline-flex [&_svg]:size-4">{t.icon}</span>}
              {t.label}
              {badge != null && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-px text-xs leading-4 tabular-nums",
                    selected && (t.badgeTone ?? "default") === "default" ? "bg-primary-foreground/20 text-primary-foreground" : TONES[t.badgeTone ?? "default"],
                  )}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`${uid}-panel-${t.id}`}
          aria-labelledby={`${uid}-tab-${t.id}`}
          data-tabs-owner={uid}
          data-tab-id={t.id}
          hidden={t.id !== current}
          className="min-w-0 space-y-6 [&_[id]]:scroll-mt-28"
        >
          {t.content}
        </div>
      ))}
    </div>
  );
}
