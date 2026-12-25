import Link from "@/components/ui/navigation-link";
import { ArrowUpRight, ListChecks } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { InboxTask } from "@/lib/inbox/model";
import type { TFunction } from "@/lib/i18n/translate";
import type { TranslationKey } from "@/lib/i18n/types";

export function InboxView({ tasks,t,shop }: { tasks:InboxTask[];t:TFunction;shop?:string }) {
  if(!tasks.length)return null;
  return <section id="operations" aria-labelledby="todo-heading" className="scroll-mt-16 overflow-hidden rounded-xl border bg-card">
    <header className="flex flex-wrap items-center gap-2 border-b bg-muted/30 px-4 py-3">
      <ListChecks className="size-4 text-primary"/>
      <h2 id="todo-heading" className="font-semibold">{t("inbox.title")}</h2>
      <span className="rounded-md bg-primary/10 px-2 text-xs font-medium tabular-nums text-primary">{tasks.length}</span>
      {shop&&<span className="ml-auto truncate text-xs text-muted-foreground">{shop}</span>}
    </header>
    <ul className="divide-y" data-testid="inbox-list">
      {tasks.map(task=>{
        const label=t(`inbox.tasks.${task.taskKey}.title` as TranslationKey,task.vars);
        return <li key={task.id} data-testid={"inbox-task-"+task.taskKey} className="flex items-center gap-3 px-4 py-2">
          <span className="min-w-0 flex-1 break-words text-sm">{label}</span>
          <Link prefetch={false} className={buttonVariants({variant:"outline",size:"sm"})}
            href={task.href} aria-label={t("inbox.fix")+" · "+label}>
            {t("inbox.fix")}<ArrowUpRight className="size-3.5"/>
          </Link>
        </li>;
      })}
    </ul>
  </section>;
}
