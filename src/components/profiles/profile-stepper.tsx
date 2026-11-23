"use client";

import { useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import { PROFILE_STEPS, resolveStepHash, type ProfileStepId } from "@/lib/profiles/steps";

const FOCUSABLE = "input, textarea, select, button, [role=combobox]";

/** Eleman kimliğine kaydırır; alan ise odaklar. */
function scrollToAnchor(anchor: string) {
  const el = document.getElementById(anchor);
  if (!el) return;
  el.scrollIntoView({ block: "start" });
  const target = el.matches(FOCUSABLE) ? el : null;
  target?.focus({ preventScroll: true });
}

/**
 * Adım gezintisi: URL hash'i (#urun, #varyasyon, #etsy, #medya + eski sekme kimlikleri + sayfa içi eleman kimlikleri) <-> aktif adım.
 * `goTo(adım, eleman?)` adımı açar ve (varsa) elemana kaydırır. Özel hash'ler (#hazirlik, #bagli-ilanlar) `onPanel` ile bildirilir.
 */
export function useStepNavigation({
  active,
  onActive,
  onPanel,
  rootRef,
}: {
  active: ProfileStepId;
  onActive: (id: ProfileStepId) => void;
  onPanel: (panel: "linked" | "readiness") => void;
  rootRef: React.RefObject<HTMLDivElement | null>;
}) {
  const latest = useRef({ onActive, onPanel });
  useEffect(() => {
    latest.current = { onActive, onPanel };
  });

  const goTo = useCallback((step: ProfileStepId, anchor?: string, scrollTop = true) => {
    latest.current.onActive(step);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (anchor && document.getElementById(anchor)) scrollToAnchor(anchor);
        else if (scrollTop) {
          const root = rootRef.current;
          if (root && root.getBoundingClientRect().top < 56) root.scrollIntoView({ block: "start" });
        }
      }),
    );
  }, [rootRef]);

  // Hash -> adım (ilk yükleme, hashchange, geri/ileri).
  useEffect(() => {
    const apply = () => {
      const hash = window.location.hash;
      const target = resolveStepHash(hash);
      if (target && "panel" in target) {
        latest.current.onPanel(target.panel);
        if (target.panel === "readiness") requestAnimationFrame(() => document.getElementById("hazirlik")?.scrollIntoView({ block: "nearest" }));
        return;
      }
      if (target) {
        goTo(target.step, target.anchor, false);
        return;
      }
      // Bilinmeyen hash: sayfadaki bir eleman kimliğiyse, onu içeren adıma git.
      const id = hash.length > 1 ? decodeURIComponent(hash.slice(1)) : "";
      const owner = id ? document.getElementById(id)?.closest<HTMLElement>("[data-step]") : null;
      const step = owner?.dataset.step as ProfileStepId | undefined;
      if (step && PROFILE_STEPS.includes(step)) goTo(step, id, false);
    };
    apply();
    window.addEventListener("hashchange", apply);
    window.addEventListener("popstate", apply);
    return () => {
      window.removeEventListener("hashchange", apply);
      window.removeEventListener("popstate", apply);
    };
  }, [goTo]);

  // Adım -> hash (replaceState; geçmiş şişmez). Hash zaten bu adıma çözülüyorsa dokunulmaz.
  const prev = useRef(active);
  useEffect(() => {
    if (prev.current === active) return;
    prev.current = active;
    const target = resolveStepHash(window.location.hash);
    if (target && "step" in target && target.step === active) return;
    try {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${active}`);
    } catch {
      // yok say
    }
  }, [active]);

  return { goTo };
}

export type StepDef = { id: ProfileStepId; label: string; errorCount?: number };

/** Üstteki yatay adım çubuğu: numaralı adımlar, adım başına hata sayısı rozeti. */
export function ProfileStepper({ steps, active, onSelect }: { steps: readonly StepDef[]; active: ProfileStepId; onSelect: (id: ProfileStepId) => void }) {
  const t = useT();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  return (
    <div
      role="tablist"
      aria-label={t("profiles.editor.steps.label")}
      data-testid="profile-stepper"
      onKeyDown={(e) => {
        const idx = steps.findIndex((s) => s.id === active);
        let next = -1;
        if (e.key === "ArrowRight") next = (idx + 1) % steps.length;
        else if (e.key === "ArrowLeft") next = (idx - 1 + steps.length) % steps.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = steps.length - 1;
        if (next < 0) return;
        e.preventDefault();
        onSelect(steps[next].id);
        buttons.current.get(steps[next].id)?.focus();
      }}
      className="sticky top-14 z-10 grid grid-cols-4 gap-1 rounded-xl border bg-background/90 p-1 backdrop-blur"
    >
      {steps.map((s, i) => {
        const selected = s.id === active;
        const errors = s.errorCount ?? 0;
        return (
          <button
            key={s.id}
            ref={(el) => {
              if (el) buttons.current.set(s.id, el);
              else buttons.current.delete(s.id);
            }}
            type="button"
            role="tab"
            id={`step-tab-${s.id}`}
            aria-selected={selected}
            aria-controls={`step-panel-${s.id}`}
            tabIndex={selected ? 0 : -1}
            data-tab={s.id}
            onClick={() => onSelect(s.id)}
            className={cn(
              "flex min-w-0 items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:justify-start sm:px-3",
              selected ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums",
                selected ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {i + 1}
            </span>
            <span className="hidden truncate sm:inline">{s.label}</span>
            {errors > 0 && (
              <span
                className="rounded-full bg-destructive px-1.5 py-px text-xs leading-4 text-white tabular-nums"
                title={t("profiles.editor.steps.errors", { count: errors })}
                aria-label={t("profiles.editor.steps.errors", { count: errors })}
              >
                {errors}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
