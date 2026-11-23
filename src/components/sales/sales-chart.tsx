"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber, formatUsdCompact, formatUsdCents } from "@/components/dashboard/format";
import { INTL_TAGS } from "@/lib/i18n/config";
import { useLocale, useT } from "@/lib/i18n/client";

export type SalesPoint = {
  label: string;
  /** Dolar */
  revenue: number;
  profit: number;
  orders: number;
};

type TooltipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: SalesPoint }> };

function SalesTooltip({ active, payload }: TooltipProps) {
  const t = useT();
  const locale = useLocale();
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{p.label}</p>
      <p className="mt-1 tabular-nums">{t("sales.chart.revenue")}: {formatUsdCents(Math.round(p.revenue * 100))}</p>
      <p className="tabular-nums">{t("sales.chart.profit")}: {formatUsdCents(Math.round(p.profit * 100))}</p>
      <p className="tabular-nums text-muted-foreground">{t("sales.chart.orders")}: {formatNumber(p.orders, INTL_TAGS[locale])}</p>
    </div>
  );
}

export function SalesChart({ data }: { data: SalesPoint[] }) {
  const t = useT();
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={16}
            interval="preserveStartEnd"
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={64}
            tickFormatter={(v: number) => formatUsdCompact(v)}
            tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
          />
          <Tooltip cursor={{ fill: "var(--muted)" }} content={<SalesTooltip />} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="revenue" name={t("sales.chart.revenue")} fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="profit" name={t("sales.chart.profit")} fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
