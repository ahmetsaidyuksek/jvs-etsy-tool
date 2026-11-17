"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber, formatUsdCompact, formatUsdCents } from "@/components/dashboard/format";

export type RevenuePoint = {
  /** Kisa etiket, ornek: "17 Kas" */
  label: string;
  /** Uzun etiket, ornek: "17 Kasım 2026" */
  fullLabel: string;
  /** Dolar cinsinden gelir */
  revenue: number;
  orders: number;
};

type TooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: RevenuePoint }>;
};

function RevenueTooltip({ active, payload }: TooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{point.fullLabel}</p>
      <p className="mt-1 tabular-nums">Gelir: {formatUsdCents(Math.round(point.revenue * 100))}</p>
      <p className="tabular-nums text-muted-foreground">Sipariş: {formatNumber(point.orders)}</p>
    </div>
  );
}

export function RevenueChart({ data }: { data: RevenuePoint[] }) {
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
          <Tooltip cursor={{ fill: "var(--muted)" }} content={<RevenueTooltip />} />
          <Bar dataKey="revenue" name="Gelir" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
