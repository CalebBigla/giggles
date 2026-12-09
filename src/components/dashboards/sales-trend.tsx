import { Area, AreaChart, CartesianGrid, Line, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatCompactNaira, formatShortDate } from "@/lib/format";
import { addDays } from "@/lib/dashboard-filters";

const config = {
  value: { label: "This period", color: "var(--color-primary)" },
  previous: { label: "Previous period", color: "var(--color-muted-foreground)" },
} satisfies ChartConfig;

/** Daily sales across the range, with the previous period of equal length as a dashed line. */
export function SalesTrend({ from, to, prevFrom, cur, prev, height = "h-64" }: {
  from: string; to: string; prevFrom: string;
  cur: { date: string; value: number }[]; prev: { date: string; value: number }[]; height?: string;
}) {
  const c = new Map(cur.map((d) => [d.date, d.value]));
  const p = new Map(prev.map((d) => [d.date, d.value]));
  const data: { label: string; value: number; previous: number }[] = [];
  for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) {
    data.push({ label: formatShortDate(d), value: c.get(d) ?? 0, previous: p.get(addDays(prevFrom, i)) ?? 0 });
  }
  return (
    <ChartContainer config={config} className={`${height} w-full aspect-auto`}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.22} />
            <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--color-border)" />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={8} interval="preserveStartEnd" minTickGap={24} />
        <YAxis axisLine={false} tickLine={false} width={58} tickFormatter={(v: number) => formatCompactNaira(v)} />
        <ChartTooltip content={<ChartTooltipContent indicator="line" formatter={(v, n) => (
          <div className="flex min-w-36 justify-between gap-4"><span className="text-muted-foreground">{config[n as keyof typeof config]?.label}</span><strong className="tabular-nums">{formatCompactNaira(Number(v))}</strong></div>
        )} />} />
        <Line isAnimationActive={false} dataKey="previous" type="monotone" stroke="var(--color-muted-foreground)" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
        <Area isAnimationActive={false} dataKey="value" type="monotone" stroke="var(--color-primary)" strokeWidth={2.25} fill="url(#trend-fill)" dot={false} />
      </AreaChart>
    </ChartContainer>
  );
}
