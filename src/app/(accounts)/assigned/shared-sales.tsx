import Link from "next/link";
import { Download, ReceiptText, CalendarRange } from "lucide-react";
import type { AuthSession } from "@/lib/auth/store";
import type { ShopMetrics } from "@/lib/team/reports";
import { formatMinor } from "@/lib/etsy/dashboard-metrics";
import { assignedReports } from "@/lib/i18n/dictionaries/assigned-reports";
import { assignedExpensesText } from "@/lib/i18n/dictionaries/assigned-expenses";
import { sharedMetrics } from "@/lib/i18n/dictionaries/shared-metrics";
import { shopLibrary } from "@/lib/i18n/dictionaries/shop-library";
import { teamActivity } from "@/lib/i18n/dictionaries/team-activity";
import { INTL_TAGS, type Locale } from "@/lib/i18n/config";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Expenses } from "./expenses";

const table = "w-full whitespace-nowrap text-left text-sm tabular-nums [&_tr]:border-b [&_tr:last-child]:border-0 [&_td]:py-3 [&_td]:pr-4 [&_th]:pb-3 [&_th]:pr-4 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground";
const small = buttonVariants({ size: "sm", variant: "outline" });

export async function SharedSales({ session, data, locale }: { session: AuthSession; data: ShopMetrics; locale: Locale }) {
  const { access, range, details, orders, page, more, history, show } = data;
  const { shopRecordId: id, keys } = access;
  const d = sharedMetrics[locale], report = assignedReports[locale], nav = shopLibrary[locale];
  const tag = INTL_TAGS[locale];
  const dateTime = new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  const link = (n: number) => "/sales?" + new URLSearchParams({from: range.from, to: range.to, page: String(n)});
  return <>
    {details && <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2 text-base"><ReceiptText className="size-4 text-primary"/>{d.orders}</CardTitle>
        {keys.includes("sales.export") && <a href={"/api/assigned/export?shop=" + encodeURIComponent(id)}
          className={small} download><Download/>{d.download}</a>}
      </CardHeader>
      <CardContent>
        {!orders.length ? <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">{d.missing}</p> :
          <div className="overflow-x-auto"><table className={table}>
            <thead><tr><th scope="col">{d.reference}</th><th scope="col">{teamActivity[locale].time}</th>
              <th scope="col">{d.status}</th>{show.revenue && <th scope="col" className="text-right">{d.gross}</th>}</tr></thead>
            <tbody>{orders.map(order => <tr key={order.id}>
              <td className="font-medium">{order.id}</td>
              <td><time dateTime={order.date}>{dateTime.format(new Date(order.date))}</time></td>
              <td><Badge variant="secondary">{order.status || "—"}</Badge></td>
              {show.revenue && <td className="text-right">{order.amount
                ? new Intl.NumberFormat(tag, { style: "currency", currency: order.amount.currency, currencyDisplay: "code" }).format(order.amount.cents / 100)
                : "—"}</td>}
            </tr>)}</tbody>
          </table></div>}
        {(page > 1 || more) && <nav className="mt-4 flex flex-wrap items-center justify-end gap-3 text-sm">
          {page > 1 && <Link prefetch={false} className={small} href={link(page-1)}>{nav.previous}</Link>}
          <span>{teamActivity[locale].page} {page}</span>
          {more && <Link prefetch={false} className={small} href={link(page+1)}>{nav.next}</Link>}
        </nav>}
      </CardContent>
    </Card>}
    {show.cost && <Card className="min-w-0">
      <CardHeader><CardTitle className="flex gap-2 items-center text-base"><CalendarRange className="size-4 text-primary"/>{d.history}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {!history.length ? <p className="text-sm text-muted-foreground">{assignedExpensesText[locale].empty}</p> :
          <div className="overflow-x-auto"><table className={table}>
            <thead><tr><th scope="col">{d.period}</th><th scope="col" className="text-right">{report.cost}</th>
              {show.profit && <th scope="col" className="text-right">{report.profit}</th>}</tr></thead>
            <tbody>{history.map(item => <tr key={item.from + item.to + item.currency}>
              <td><Link className="underline underline-offset-4" prefetch={false} title={d.useRange}
                href={"/sales?" + new URLSearchParams({ from: item.from, to: item.to })}>
                {item.from} — {item.to} · {item.currency}
              </Link></td>
              <td className="text-right">{formatMinor(item.cost, item.currency, tag)}</td>
              {show.profit && <td className="text-right">{formatMinor(item.profit, item.currency, tag)}</td>}
            </tr>)}</tbody>
          </table></div>}
        <p className="text-xs text-muted-foreground">{report.costNote}</p>
      </CardContent>
    </Card>}
    {keys.includes("sales.cost") && keys.includes("sales.expenses") &&
      <Expenses session={session} id={id} range={range}/>}
  </>;
}
