import { SelectShopButton } from "../shops/select-shop-button";
import { sharedMetrics } from "@/lib/i18n/dictionaries/shared-metrics";
import {shopLibrary} from "@/lib/i18n/dictionaries/shop-library";
import Link from "next/link";
import { assignedReports } from "@/lib/i18n/dictionaries/assigned-reports";
import type { Locale } from "@/lib/i18n/config";
import { currencyScale } from "@/lib/etsy/dashboard-metrics";
import type { AssignedReport } from "@/lib/team/reports";

const control = "rounded-md border bg-background px-3 py-2 text-sm";

export function ReportNav({ workspaces, current, locale }: {
  workspaces: { id: string; name: string }[];
  current?: string;
  locale: Locale;
}) {
  const d = assignedReports[locale];
  if (!workspaces.length) return null;
  return <nav aria-label={d.reports} className="flex flex-wrap items-center gap-2">
    <span className="text-muted-foreground">{d.reports}</span>
    {workspaces.map(ws => <Link key={ws.id} prefetch={false} aria-current={current === ws.id ? "page" : undefined}
      className={control + (current === ws.id ? " ring-2 ring-primary" : "")}
      href={`/?report=${encodeURIComponent(ws.id)}`}>
      {ws.name} · {d.all}
    </Link>)}
  </nav>;
}

export function Reports({ data, locale, requested }: { requested:number; data: AssignedReport | null; locale: Locale }) {
  const d = assignedReports[locale];
  if (!data) return <p role="alert" className="rounded-xl border p-5">{d.noAccess}</p>;
  const { workspace, workspaceId, choices, group, from, to, rows, totals, show } = data;
  const pages=Math.ceil(rows.length/50);
  const page=Number.isSafeInteger(requested)?Math.max(1,Math.min(requested,pages)):1;
  const link=(p:number)=>"/?"+new URLSearchParams({report:workspaceId,group,from,to,page:String(p)});
  const groupLabel = (option: AssignedReport["choices"][number], i: number) => option.name ?? d.group + " " + (i + 1);
  const selected = choices.findIndex(option => option.id === group);
  const title = selected < 0 ? d.all : groupLabel(choices[selected], selected);
  const formats = new Map<string, Intl.NumberFormat>();
  const money = (value: number | null, code: string) => {
    const scale = currencyScale(code);
    if (value === null || !scale) return "—";
    if (!formats.has(code)) formats.set(code, new Intl.NumberFormat(locale, {
      style: "currency", currency: code, currencyDisplay: "code",
    }));
    return formats.get(code)?.format(value / scale);
  };
  const keys = (["revenue", "cost", "profit"] as const).filter(key => show[key]);
  const cols = { revenue: d.sales, cost: d.cost, profit: d.profit };
  const metricCells = (row: AssignedReport["totals"]) => <>
    {totals.orders !== null && <td>{row.orders ?? "—"}</td>}
    {totals.listings !== null && <td>{row.listings ?? "—"}</td>}
    {keys.map(key => <td key={key}>{row.amounts.length
      ? row.amounts.map(value => <div key={value.currency}>{money(value[key], value.currency)}</div>)
      : "—"}</td>)}
  </>;
  return <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 text-sm shadow-xs md:p-6">
    <header className="space-y-1">
      <h2 className="font-heading text-lg font-semibold tracking-tight">{workspace} · {title}</h2>
      <p className="text-muted-foreground">{d.scopeNote}</p>
    </header>
    <form action="/" method="get" className="flex flex-wrap items-end gap-3">
      <input name="report" value={workspaceId} type="hidden" />
      <label className="grid gap-1">{d.scope}
        <select key={group} className={control} name="group" defaultValue={group}>
          <option value="">{d.all}</option>
          {choices.map((choice, i) => <option key={choice.id} value={choice.id}>{groupLabel(choice, i)}</option>)}
        </select>
      </label>
      <label className="grid gap-1">{d.from}
        <input type="date" className={control} name="from" key={from} defaultValue={from} required />
      </label>
      <label className="grid gap-1">{d.to}
        <input type="date" className={control} name="to" key={to} defaultValue={to} required />
      </label>
      <button className="rounded-md bg-primary px-4 py-2 text-primary-foreground">{d.run}</button>
      <Link prefetch={false} className={control} href={`/?report=${encodeURIComponent(workspaceId)}&group=${encodeURIComponent(group)}`}>{d.current}</Link>
    </form>
    <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap text-right tabular-nums [&_tr]:border-b [&_td]:p-3 [&_th]:p-3">
        <caption className="pb-2 text-left text-muted-foreground">{from} — {to} UTC</caption>
        <thead className="bg-muted/50"><tr>
          <th scope="col" className="text-left">{d.shops}</th>
          {totals.orders !== null && <th scope="col">{d.orders}</th>}
          {totals.listings !== null && <th scope="col">{d.listings}</th>}
          {keys.map(key => <th key={key} scope="col">{cols[key]}</th>)}
        </tr></thead>
        <tbody>{rows.slice((page-1)*50,page*50).map(row => <tr key={row.id}>
          <th scope="row" className="text-left font-medium">
            <SelectShopButton icon="open" destination="/" id={"shared:" + row.id} label={sharedMetrics[locale].open + " · " + row.name}/>
          </th>
          {metricCells(row)}
        </tr>)}</tbody>
        <tfoot><tr className="bg-muted/50 font-semibold">
          <th scope="row" className="text-left">{d.total}</th>
          {metricCells(totals)}
        </tr></tfoot>
      </table>
    </div>
    {pages>1&&<nav className="flex items-center justify-end gap-3">
      {page>1&&<Link className={control} prefetch={false} href={link(page-1)}>{shopLibrary[locale].previous}</Link>}
      <span>{page} / {pages}</span>
      {page<pages&&<Link className={control} prefetch={false} href={link(page+1)}>{shopLibrary[locale].next}</Link>}
    </nav>}
    {(show.cost || show.profit) && <p className="text-xs text-muted-foreground">{d.costNote}</p>}
  </section>;
}
