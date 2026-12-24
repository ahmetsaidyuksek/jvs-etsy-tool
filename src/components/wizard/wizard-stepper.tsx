"use client";

import Link from "@/components/ui/navigation-link";
import { Check } from "lucide-react";
import { cn } from "cn";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { WIZARD_STEPS, isStepReachable, stepHref, stepIndex, type WizardState, type WizardStep } from "@/lib/wizard/state";

const STEP_KEY: Record<WizardStep, TranslationKey> = {
  pick: "gen.stepPick",
  upload: "wizard.steps.upload",
  mockup: "wizard.steps.mockup",
  text: "wizard.steps.text",
  review: "wizard.steps.review",
};

/** Ust adim cubugu: 1 Yukle -> 2 Mockup -> 3 Metin -> 4 Incele ve gonder. Durum URL'de tasinir. */
export function WizardStepper({ state }: { state: WizardState }) {
  const t = useT();
  const current = stepIndex(state.step);
  return (
    <nav aria-label={t("wizard.stepperAria")} data-testid="wizard-stepper">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {WIZARD_STEPS.map((step, i) => {
          const done = i < current;
          const active = i === current;
          const label = step === "pick" && state.step === "upload" ? STEP_KEY.upload : STEP_KEY[step];
          const reachable = isStepReachable(state, step);
          const body = (
            <>
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold tabular-nums",
                  active && "border-primary bg-primary text-primary-foreground",
                  done && "border-primary/50 bg-primary/10 text-primary",
                  !active && !done && "text-muted-foreground",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className={cn("min-w-0 truncate text-sm font-medium", !active && "text-muted-foreground")}>{t(label)}</span>
            </>
          );
          const cls = cn(
            "flex items-center gap-2 rounded-xl border p-2.5 transition-colors",
            active ? "border-primary/60 bg-card shadow-sm" : "bg-card/50",
            reachable && !active && "hover:bg-muted",
            !reachable && "opacity-60",
          );
          return (
            <li key={step}>
              {reachable && !active ? (
                <Link href={stepHref(state, step)} className={cls}>
                  {body}
                </Link>
              ) : (
                <div className={cls} aria-current={active ? "step" : undefined}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
