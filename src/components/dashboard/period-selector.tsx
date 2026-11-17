import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PERIOD_OPTIONS, type PeriodDays } from "@/components/dashboard/format";

export function PeriodSelector({ days }: { days: PeriodDays }) {
  return (
    <nav aria-label="Dönem seçimi" className="inline-flex flex-wrap gap-1 rounded-lg border p-1">
      {PERIOD_OPTIONS.map((option) => {
        const active = option === days;
        return (
          <Link
            key={option}
            href={`/?days=${option}`}
            aria-current={active ? "page" : undefined}
            className={buttonVariants({ variant: active ? "default" : "ghost", size: "sm" })}
          >
            {option} gün
          </Link>
        );
      })}
    </nav>
  );
}
