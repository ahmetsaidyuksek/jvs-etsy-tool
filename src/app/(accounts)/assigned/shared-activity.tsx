import Link from "next/link";
import { CheckCircle2, CircleAlert, ShieldX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { INTL_TAGS, type Locale } from "@/lib/i18n/config";
import { sharedMetrics } from "@/lib/i18n/dictionaries/shared-metrics";
import { teamActivity } from "@/lib/i18n/dictionaries/team-activity";
import { label, labels, permissionName } from "@/lib/team/labels";
import { permissions } from "@/lib/team/permissions";
import type { ShopActivity } from "@/lib/team/reports";

const field = "min-w-0 max-w-full rounded-md border bg-background p-2 text-sm";
type Props = {
  page: ShopActivity | null;
  query: Record<string, string | string[] | undefined>;
  locale: Locale;
};

export function SharedActivity({ page, query, locale }: Props) {
  const t = teamActivity[locale], d = sharedMetrics[locale], team = labels[locale];
  if (!page) return <div role="alert" className="rounded-lg border p-4 text-sm">
    {t.invalid} <Link href="/activity" prefetch={false} className="underline underline-offset-4">{t.clear}</Link>
  </div>;
  const date = new Intl.DateTimeFormat(INTL_TAGS[locale], { timeZone: "UTC", dateStyle: "medium" });
  const time = new Intl.DateTimeFormat(INTL_TAGS[locale], { timeZone: "UTC", timeStyle: "medium" });
  const result = (key: string) => ["ok", "failed", "denied"].includes(key) ? label(team, key) : d.other;
  const action = (key: string) => {
    const permission = permissions.find(p => p === key);
    if (permission) return permissionName(team, permission);
    if (key === "open") return t.open;
    if (key === "assign") return team.changeRole;
    if (key === "review") return team.reviewEvent;
    const name = label(team, key);
    return name === key ? d.other : name;
  };
  const filters = Object.fromEntries(["action", "result", "from", "to"].map(key => [key, String(query[key] ?? "")]));
  const href = (n: number) => "/activity?" + new URLSearchParams({ ...filters, page: String(n) });
  const byDate = new Map<string, ShopActivity["events"]>();
  for (const e of page.events) {
    const day = e.time.slice(0,10);
    const events = byDate.get(day) ?? [];
    events.push(e);
    byDate.set(day, events);
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="secondary">{page.shop ? team.shop : d.mine}</Badge>
      <p className="text-xs text-muted-foreground">{d.utc}</p>
    </div>
    <form method="get" action="/activity" key={href(1)} className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4 text-sm">
      <label className="grid min-w-0 grow gap-1.5">{t.action}
        <select name="action" defaultValue={filters.action} className={field}>
          <option value="">{team.all}</option>
          {page.choices.map(c => <option key={c} value={c}>{action(c)}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1.5">{t.result}
        <select name="result" className={field} defaultValue={filters.result}>
          <option value="">{team.all}</option>
          {["ok", "failed", "denied"].map(r => <option key={r} value={r}>{result(r)}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1.5">{t.from}<input type="date" name="from" defaultValue={filters.from} className={field}/></label>
      <label className="grid min-w-0 gap-1.5">{t.to}<input type="date" name="to" defaultValue={filters.to} className={field}/></label>
      <button type="submit" className={buttonVariants()}>{t.filter}</button>
      <Link href="/activity" prefetch={false} className={buttonVariants({variant:"ghost"})}>{t.clear}</Link>
    </form>
    {!page.events.length && <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{t.empty}</p>}
    {[...byDate].map(([day, rows]) => <section key={day} className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{date.format(new Date(day))}</h2>
      <ul className="divide-y rounded-lg border bg-card">
        {rows.map((event, index) => {
          const Icon = event.result === "ok" ? CheckCircle2 : event.result === "denied" ? ShieldX : CircleAlert;
          return <li key={index} className="flex items-start gap-3 px-4 py-3">
            <Icon className={"mt-0.5 size-4 shrink-0 " + (event.result === "ok" ? "text-emerald-600" : "text-destructive")}/>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{action(event.action)}</span>
              <span className="text-xs text-muted-foreground">{event.mine ? d.yours : d.others}</span>
              <Badge variant="outline">{result(event.result)}</Badge>
            </div>
            <time dateTime={event.time} className="shrink-0 text-xs tabular-nums text-muted-foreground">{time.format(new Date(event.time))}</time>
          </li>;
        })}
      </ul>
    </section>)}
    {!!page.count && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{page.count} {t.events} · {t.page} {page.page} / {page.pages}</span>
      <nav className="flex gap-2">
        {page.page > 1 && <Link href={href(page.page-1)} prefetch={false} className={buttonVariants({variant:"outline",size:"sm"})}>{t.previous}</Link>}
        {page.page < page.pages && <Link href={href(page.page+1)} prefetch={false} className={buttonVariants({variant:"outline",size:"sm"})}>{t.next}</Link>}
      </nav>
    </div>}
  </div>;
}
