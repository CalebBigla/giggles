import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatCompactNaira, formatNaira, formatShortDate } from "@/lib/format";

const config = {
  cash: { label: "Cash", color: "var(--color-chart-cash)" },
  transfer: { label: "Transfer", color: "var(--color-chart-transfer)" },
} satisfies ChartConfig;

/** Legend for the two series; shown in the card header (identity never by colour alone). */
export function MoneyInLegend() {
  return (
    <div className="flex shrink-0 items-center gap-4 text-caption text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-chart-cash" />
        Cash
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-2.5 rounded-[3px] bg-chart-transfer" />
        Transfer
      </span>
    </div>
  );
}

/**
 * Money paid by customers per day, cash and transfer stacked (one axis, naira).
 * Segments are separated by a 2px card-coloured gap; the top end is rounded.
 * A visually hidden table gives the same figures to screen readers.
 */
export function MoneyInChart({
  days,
  height = "h-64 sm:h-72",
}: {
  days: { date: string; cash: number; transfer: number }[];
  height?: string;
}) {
  const data = days.map((d) => ({ ...d, label: formatShortDate(d.date) }));
  return (
    <>
      <ChartContainer config={config} className={`chart-rise ${height} w-full aspect-auto`}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--color-border)" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={8} interval="preserveStartEnd" minTickGap={24} />
          <YAxis axisLine={false} tickLine={false} width={58} tickFormatter={(v: number) => formatCompactNaira(v)} />
          <ChartTooltip
            cursor={{ fill: "var(--color-muted)", opacity: 0.6 }}
            content={
              <ChartTooltipContent
                indicator="dot"
                formatter={(v, n, item) => (
                  <div className="flex min-w-40 flex-col gap-1">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">{config[n as keyof typeof config]?.label}</span>
                      <strong className="tabular-nums">{formatNaira(Number(v))}</strong>
                    </div>
                    {n === "transfer" && (
                      <div className="flex justify-between gap-4 border-t border-border pt-1">
                        <span className="text-muted-foreground">Total</span>
                        <strong className="tabular-nums">
                          {formatNaira(Number(item.payload.cash) + Number(item.payload.transfer))}
                        </strong>
                      </div>
                    )}
                  </div>
                )}
              />
            }
          />
          <Bar dataKey="cash" stackId="money" fill="var(--color-chart-cash)" stroke="var(--color-card)" strokeWidth={2} maxBarSize={36} isAnimationActive={false} />
          <Bar dataKey="transfer" stackId="money" fill="var(--color-chart-transfer)" stroke="var(--color-card)" strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <table className="sr-only">
        <caption>Money paid by customers per day</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Cash</th>
            <th>Transfer</th>
          </tr>
        </thead>
        <tbody>
          {days
            .filter((d) => d.cash || d.transfer)
            .map((d) => (
              <tr key={d.date}>
                <td>{formatShortDate(d.date)}</td>
                <td>{formatNaira(d.cash)}</td>
                <td>{formatNaira(d.transfer)}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </>
  );
}
