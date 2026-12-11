import { useMemo, useState } from "react";
import { Clock, Flag, MapPin, ShoppingBag, Timer } from "lucide-react";
import { DataGate, EmptyState, FilterSelect, MetricCard, Panel } from "@/components/shared";
import { AppShell } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { RepVisitFlow } from "@/components/visits/visit-flow";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { orderTotal, useCustomerOrders } from "@/hooks/use-orders";
import { useCloseStaleVisits, useTicker, useVisitsForDay, type Visit } from "@/hooks/use-visits";
import { formatNaira, formatNumber } from "@/lib/format";
import { getAccessScope } from "@/lib/session";
import { useAuth } from "@/contexts/auth-context";
import {
  clockOffsetMinutes,
  flagLabel,
  formatDuration,
  formatTimer,
  ordersInVisit,
  outcomeLabel,
  outcomeTone,
  secondsBetween,
  visitFlags,
  visitMinutes,
} from "@/lib/visits";

const localToday = () => new Date().toLocaleDateString("en-CA");
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" });

/**
 * Visits. A rep starts and runs their visit here (pick customer → check in → raise
 * order → check out) and sees today's visits. The Owner and managers see who is in a
 * shop right now, each visit's duration and orders, and the flags (very short, left open).
 */
export function VisitsPage() {
  const { db } = useLiveWorkspace();
  const { user } = useAuth();
  const scope = getAccessScope(db, user?.id ?? "");
  const isRep = scope.user.role === "sales_rep";
  const [day, setDay] = useState(localToday());
  const [rep, setRep] = useState("all");
  useCloseStaleVisits(true);
  const { data: visits = [], isLoading, error } = useVisitsForDay(day);
  const { data: orders = [] } = useCustomerOrders();
  const now = useTicker(15000);
  const isToday = day === localToday();
  const name = (id: string) => db.users.find((u) => u.id === id)?.name ?? "Unknown";
  const customer = (id: string) => db.customers.find((c) => c.id === id)?.name ?? "Customer";

  const rows = visits.filter((v) => rep === "all" || v.repId === rep);
  const withOrders = useMemo(
    () =>
      rows.map((v) => {
        const raised = ordersInVisit(orders, v, now).filter(
          (o) => o.status !== "cancelled" && o.status !== "voided",
        );
        return { v, raised, value: raised.reduce((s, o) => s + orderTotal(o), 0) };
      }),
    [rows, orders, now],
  );
  const reps = useMemo(() => {
    const by = new Map<
      string,
      { visits: number; minutes: number; orders: number; flagged: number }
    >();
    for (const v of visits) {
      const r = by.get(v.repId) ?? { visits: 0, minutes: 0, orders: 0, flagged: 0 };
      r.visits += 1;
      r.minutes += visitMinutes(v, now);
      r.orders += ordersInVisit(orders, v, now).filter(
        (o) => o.status !== "cancelled" && o.status !== "voided",
      ).length;
      if (visitFlags(v).length) r.flagged += 1;
      by.set(v.repId, r);
    }
    return [...by.entries()].sort((a, b) => b[1].visits - a[1].visits);
  }, [visits, orders, now]);
  const live = rows.filter((v) => !v.checkOutAt);
  const totalMinutes = rows.reduce((s, v) => s + visitMinutes(v, now), 0);
  const ordersRaised = withOrders.reduce((s, x) => s + x.raised.length, 0);
  const flagged = rows.filter((v) => visitFlags(v).length > 0).length;

  return (
    <AppShell
      title="Visits"
      subtitle={
        isRep
          ? "Check in at the shop, raise the order, then check out."
          : "Who is in a shop now, for how long, and what they raised."
      }
      actions={
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="date"
            aria-label="Day"
            value={day}
            max={localToday()}
            onChange={(e) => setDay(e.target.value || localToday())}
            className="sm:w-44"
          />
          {!isRep && (
            <FilterSelect
              label="Rep"
              className="w-full sm:w-48"
              value={rep}
              onChange={setRep}
              options={[
                { value: "all", label: "All reps" },
                ...reps.map(([id]) => ({ value: id, label: name(id) })),
              ]}
            />
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {isRep && <RepVisitFlow db={db} scope={scope} />}

        <DataGate isLoading={isLoading} error={error}>
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <MetricCard
                icon={MapPin}
                tone="brand"
                label="Visits"
                value={formatNumber(rows.length)}
                detail={isToday ? "Today" : day}
              />
              <MetricCard
                icon={Clock}
                tone="violet"
                label="Time in shops"
                value={formatDuration(totalMinutes)}
                detail={
                  rows.length
                    ? `About ${formatDuration(Math.round(totalMinutes / rows.length))} a visit`
                    : "No visits"
                }
              />
              <MetricCard
                icon={ShoppingBag}
                tone="success"
                label="Orders raised"
                value={formatNumber(ordersRaised)}
                detail={formatNaira(withOrders.reduce((s, x) => s + x.value, 0))}
              />
              {isRep ? (
                <MetricCard
                  icon={Flag}
                  tone={flagged ? "warning" : "success"}
                  label="Flagged"
                  value={formatNumber(flagged)}
                  detail="Very short, or left open"
                />
              ) : (
                <MetricCard
                  icon={Timer}
                  tone="warning"
                  label="In a shop now"
                  value={formatNumber(live.length)}
                  detail={
                    flagged ? `${flagged} flagged visit${flagged === 1 ? "" : "s"}` : "No flags"
                  }
                />
              )}
            </div>

            {!isRep && isToday && live.length > 0 && (
              <Panel title="In a shop now" subtitle="Live: updates as reps check in and out">
                <ul className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-3">
                  {live.map((v) => (
                    <li
                      key={v.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary-soft/60 px-4 py-3"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{name(v.repId)}</span>
                        <span className="block truncate text-caption text-muted-foreground">
                          at {customer(v.customerId)} · since {time(v.checkInAt)}
                        </span>
                      </span>
                      <span className="shrink-0 text-lg font-bold tabular-nums">
                        {formatTimer(secondsBetween(v.checkInAt, now))}
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            {!isRep && reps.length > 0 && (
              <Panel title="By rep" subtitle="Tap a rep to see only their visits">
                <ul className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-3">
                  {reps.map(([id, r]) => (
                    <li key={id}>
                      <button
                        type="button"
                        aria-pressed={rep === id}
                        onClick={() => setRep(rep === id ? "all" : id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${rep === id ? "border-primary bg-primary/10" : "border-border hover:bg-muted"}`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{name(id)}</span>
                          <span className="block truncate text-caption text-muted-foreground">
                            {formatDuration(r.minutes)} in shops · {r.orders} order
                            {r.orders === 1 ? "" : "s"}
                            {r.flagged > 0 && ` · ${r.flagged} flagged`}
                          </span>
                        </span>
                        <span className="text-lg font-bold tabular-nums">{r.visits}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            <Panel
              title={isRep ? (isToday ? "My visits today" : "My visits") : "Timeline"}
              className="overflow-hidden"
            >
              {withOrders.length ? (
                <ul className="divide-y divide-border">
                  {withOrders.map(({ v, raised, value }) => (
                    <VisitRow
                      key={v.id}
                      v={v}
                      now={now}
                      showRep={!isRep}
                      repName={name(v.repId)}
                      customerName={customer(v.customerId)}
                      orders={raised.length}
                      value={value}
                    />
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={MapPin}
                  title={isToday ? "No visits yet today." : "No visits this day."}
                />
              )}
            </Panel>
          </div>
        </DataGate>
      </div>
    </AppShell>
  );
}

function VisitRow({
  v,
  now,
  showRep,
  repName,
  customerName,
  orders,
  value,
}: {
  v: Visit;
  now: number;
  showRep: boolean;
  repName: string;
  customerName: string;
  orders: number;
  value: number;
}) {
  const flags = visitFlags(v);
  const offset = clockOffsetMinutes(v);
  return (
    <li className="grid grid-cols-[3.75rem_minmax(0,1fr)_auto] items-start gap-3 px-5 py-3">
      <span className="pt-0.5 text-sm font-bold tabular-nums">{time(v.checkInAt)}</span>
      <div className="min-w-0">
        <p className="truncate font-medium">{customerName}</p>
        <p className="truncate text-caption text-muted-foreground">
          {showRep && `${repName} · `}
          {v.checkOutAt
            ? `${time(v.checkInAt)}–${time(v.checkOutAt)} · ${formatDuration(visitMinutes(v))}`
            : `In the shop · ${formatTimer(secondsBetween(v.checkInAt, now))}`}
          {orders > 0 && ` · ${orders} order${orders === 1 ? "" : "s"} ${formatNaira(value)}`}
        </p>
        {(flags.length > 0 || offset !== null) && (
          <p className="mt-1 flex flex-wrap gap-1.5">
            {flags.map((f) => (
              <span key={f} className="status status-warning">
                {flagLabel[f]}
              </span>
            ))}
            {offset !== null && (
              <span
                className="status status-muted"
                title="The phone's clock differs from the server's; times shown are the server-checked ones"
              >
                Phone clock {Math.abs(offset)} min {offset < 0 ? "behind" : "ahead"}
              </span>
            )}
          </p>
        )}
        {v.note && <p className="mt-1 text-caption">{v.note}</p>}
      </div>
      <span
        className={`status ${v.outcome ? outcomeTone[v.outcome] : v.autoClosed ? "status-muted" : "status-violet"}`}
      >
        {v.outcome ? outcomeLabel[v.outcome] : v.autoClosed ? "Not checked out" : "Open"}
      </span>
    </li>
  );
}
