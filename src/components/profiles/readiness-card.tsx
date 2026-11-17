"use client";

import { CheckCircle2, CircleAlert, CircleDashed } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isReady, type ReadinessItem } from "@/lib/profiles/readiness";
import { cn } from "@/lib/utils";

/** "Etsy'ye hazirlik" kontrol listesi: yesil = tamam, kirmizi = eksik, gri = oneri. */
export function ReadinessCard({ items }: { items: ReadinessItem[] }) {
  const ready = isReady(items);
  return (
    <Card id="hazirlik">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          Etsy&apos;ye hazırlık
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs font-medium",
              ready ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-destructive/10 text-destructive",
            )}
          >
            {ready ? "Hazır" : `${items.filter((i) => !i.ok && !i.optional).length} eksik`}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2" data-testid="readiness-list">
          {items.map((i) => {
            const Icon = i.ok ? CheckCircle2 : i.optional ? CircleDashed : CircleAlert;
            return (
              <li key={i.key} className="flex items-start gap-2 text-sm" data-ok={i.ok ? "true" : "false"}>
                <Icon
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    i.ok ? "text-emerald-600 dark:text-emerald-400" : i.optional ? "text-muted-foreground" : "text-destructive",
                  )}
                />
                <span>
                  <span className={cn(!i.ok && !i.optional && "font-medium")}>{i.label}</span>
                  {!i.ok && i.hint && <span className="block text-xs text-muted-foreground">{i.hint}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
