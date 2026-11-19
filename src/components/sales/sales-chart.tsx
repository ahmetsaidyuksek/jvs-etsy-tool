"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber, formatUsdCompact, formatUsdCents } from "@/components/dashboard/format";

export type SalesPoint = {
  label: string;
  /** Dolar */
  revenue: number;
  profit: number;
  orders: number;
};

type TooltipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: SalesPoint }> };

function SalesTooltip({ active, payload }: TooltipProps) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{p.label}</p>
      <p className="mt-1 tabular-nums">Ciro: {formatUsdCents(Math.round(p.revenue * 100))}</p>
      <p className="tabular-nums">Tahmini net kâr: {formatUsdCents(Math.round(p.profit * 100))}</p>
      <p className="tabular-nums text-muted-foreground">Sipariş: {formatNumber(p.orders)}</p>
    </div>
  );
}

export function SalesChart({ data }: { data: SalesPoint[] }) {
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
          <Bar dataKey="revenue" name="Ciro" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="profit" name="Tahmini net kâr" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
