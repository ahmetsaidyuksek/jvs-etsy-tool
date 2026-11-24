import Link from "next/link";
import { ArrowRight, CalendarDays, ChevronDown, CircleCheck, FileText, Link2, Boxes, Package, PartyPopper, MessageSquareText, Shirt, Stethoscope, Search, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { INBOX_CATEGORIES, type InboxCategory, type InboxCategoryId, type InboxTask } from "@/lib/inbox/model";
import type { TFunction } from "@/lib/i18n/translate";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

const ICONS: Record<InboxCategoryId, LucideIcon> = {
  orders: Package,
  stock: Boxes,
  listings: FileText,
  seasons: CalendarDays,
  seo: Search,
  reviews: MessageSquareText,
  mockups: Shirt,
  connections: Link2,
  health: Stethoscope,
};

// Baglanti ve saglik sorunlari engelleyicidir: vurgulu (uyari) renk.
const URGENT: ReadonlySet<InboxCategoryId> = new Set(["connections"]);

function TaskRow({ task, t }: { task: InboxTask; t: TFunction }) {
  // Sezon gorevi: sezon adi arayuz dilinde cozulur
  const vars = typeof task.vars.seasonKey === "string" ? { ...task.vars, name: t(`seasons.names.${task.vars.seasonKey}` as TranslationKey) } : task.vars;
  const title = t(`inbox.tasks.${task.taskKey}.title` as TranslationKey, vars);
  const action = t(`inbox.tasks.${task.taskKey}.action` as TranslationKey, vars);
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4" data-testid={`inbox-task-${task.taskKey}`}>
      <p className="min-w-0 flex-1 text-sm">{title}</p>
      <Link href={task.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
        {action}
        <ArrowRight className="size-3.5" />
      </Link>
    </li>
  );
}

export function InboxView({ categories, t }: { categories: InboxCategory[]; t: TFunction }) {
  if (categories.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card px-6 py-14 text-center" data-testid="inbox-empty">
        <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <PartyPopper className="size-6" />
        </span>
        <h2 className="font-heading text-lg font-medium">{t("inbox.allClear")}</h2>
        <p className="max-w-md text-sm text-muted-foreground">{t("inbox.allClearHint")}</p>
        <Link href="/yeni-urun" className={buttonVariants()}>
          {t("inbox.newProduct")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="inbox-list">
      {INBOX_CATEGORIES.map((id) => categories.find((c) => c.id === id)).map((cat) => {
        if (!cat) return null;
        const Icon = ICONS[cat.id];
        return (
          <details key={cat.id} open className="group overflow-hidden rounded-xl border bg-card shadow-(--shadow-card)" data-testid={`inbox-cat-${cat.id}`}>
            <summary
              className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 select-none [&::-webkit-details-marker]:hidden"
              aria-label={`${t(`inbox.categories.${cat.id}` as TranslationKey)} — ${t("inbox.toggleGroup")}`}
            >
              <span className={cn("flex size-8 items-center justify-center rounded-lg", URGENT.has(cat.id) ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-secondary text-secondary-foreground")}>
                <Icon className="size-4" />
              </span>
              <h2 className="font-heading text-base font-medium">{t(`inbox.categories.${cat.id}` as TranslationKey)}</h2>
              <Badge variant="secondary" className="tabular-nums">
                {cat.total}
              </Badge>
              <ChevronDown className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <ul className="divide-y border-t">
              {cat.tasks.map((task) => (
                <TaskRow key={task.id} task={task} t={t} />
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}

export function StatusPill({ label, ok, okLabel, badLabel, href }: { label: string; ok: boolean; okLabel: string; badLabel: string; href: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs hover:bg-muted/60">
      <CircleCheck className={cn("size-3.5", ok ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")} />
      <span className="font-medium">{label}</span>
      <span className="text-muted-foreground">{ok ? okLabel : badLabel}</span>
    </Link>
  );
}
