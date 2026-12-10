import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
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
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          barCategoryGap="22%"
        >
          <CartesianGrid vertical={false} stroke="var(--color-border)" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tickMargin={8}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={58}
            tickFormatter={(v: number) => formatCompactNaira(v)}
          />
          <ChartTooltip
            cursor={{ fill: "var(--color-muted)", opacity: 0.6 }}
            content={
              <ChartTooltipContent
                indicator="dot"
                formatter={(v, n, item) => (
                  <div className="flex min-w-40 flex-col gap-1">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">
                        {config[n as keyof typeof config]?.label}
                      </span>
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
          <Bar
            dataKey="cash"
            stackId="money"
            fill="var(--color-chart-cash)"
            stroke="var(--color-card)"
            strokeWidth={2}
            maxBarSize={36}
            isAnimationActive={false}
          />
          <Bar
            dataKey="transfer"
            stackId="money"
            fill="var(--color-chart-transfer)"
            stroke="var(--color-card)"
            strokeWidth={2}
            radius={[4, 4, 0, 0]}
            maxBarSize={36}
            isAnimationActive={false}
          />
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

/**
 * Confirmed sales per rep (Phase 3c): horizontal bars, cash and transfer stacked, one
 * naira axis, largest first. Same palette and spacing as the money-in chart. The
 * tooltip adds what still waits for confirmation; a hidden table gives the figures.
 */
export function RepSalesChart({
  reps,
}: {
  reps: {
    repId: string;
    name: string;
    cash: number;
    transfer: number;
    confirmed: number;
    pending: number;
  }[];
}) {
  const data = reps.map((r) => ({ ...r, label: r.name.split(" ")[0] ?? r.name }));
  const height = Math.max(160, data.length * 44 + 24);
  return (
    <>
      <ChartContainer config={config} className="chart-rise w-full aspect-auto" style={{ height }}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 0, right: 12, bottom: 0, left: 0 }}
          barCategoryGap="28%"
        >
          <CartesianGrid horizontal={false} stroke="var(--color-border)" />
          <XAxis
            type="number"
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => formatCompactNaira(v)}
          />
          <YAxis type="category" dataKey="label" axisLine={false} tickLine={false} width={84} />
          <ChartTooltip
            cursor={{ fill: "var(--color-muted)", opacity: 0.6 }}
            content={
              <ChartTooltipContent
                indicator="dot"
                labelFormatter={(_, items) => String(items?.[0]?.payload?.name ?? "")}
                formatter={(v, n, item) => (
                  <div className="flex min-w-44 flex-col gap-1">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">
                        {config[n as keyof typeof config]?.label}
                      </span>
                      <strong className="tabular-nums">{formatNaira(Number(v))}</strong>
                    </div>
                    {n === "transfer" && (
                      <>
                        <div className="flex justify-between gap-4 border-t border-border pt-1">
                          <span className="text-muted-foreground">Confirmed</span>
                          <strong className="tabular-nums">
                            {formatNaira(Number(item.payload.confirmed))}
                          </strong>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-muted-foreground">Awaiting confirmation</span>
                          <strong className="tabular-nums">
                            {formatNaira(Number(item.payload.pending))}
                          </strong>
                        </div>
                      </>
                    )}
                  </div>
                )}
              />
            }
          />
          <Bar
            dataKey="cash"
            stackId="rep"
            fill="var(--color-chart-cash)"
            stroke="var(--color-card)"
            strokeWidth={2}
            maxBarSize={24}
            isAnimationActive={false}
          />
          <Bar
            dataKey="transfer"
            stackId="rep"
            fill="var(--color-chart-transfer)"
            stroke="var(--color-card)"
            strokeWidth={2}
            radius={[0, 4, 4, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartContainer>
      <table className="sr-only">
        <caption>Confirmed sales by rep</caption>
        <thead>
          <tr>
            <th>Rep</th>
            <th>Cash</th>
            <th>Transfer</th>
            <th>Confirmed</th>
            <th>Awaiting confirmation</th>
          </tr>
        </thead>
        <tbody>
          {reps.map((r) => (
            <tr key={r.repId}>
              <td>{r.name}</td>
              <td>{formatNaira(r.cash)}</td>
              <td>{formatNaira(r.transfer)}</td>
              <td>{formatNaira(r.confirmed)}</td>
              <td>{formatNaira(r.pending)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
