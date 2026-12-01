import { useMemo, useState } from "react";
import { MapPin, Route as RouteIcon, ShoppingBag, Clock } from "lucide-react";
import { DataGate, EmptyState, MetricCard, Panel, FilterSelect } from "@/components/shared";
import { PageHeader } from "@/components/kit/page-header";
import { Input } from "@/components/ui/input";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useVisitsForDay } from "@/hooks/use-visits";
import { outcomeLabel } from "@/components/visits/visit-panel";
import { getAccessScope } from "@/lib/session";
import { useAuth } from "@/contexts/auth-context";

const today = () => new Date().toLocaleDateString("en-CA");
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" });
const minutes = (a: string, b: string | null) => (b ? Math.max(0, Math.round((+new Date(b) - +new Date(a)) / 60000)) : null);

/** Visits per rep for one day: count per rep, then the time-ordered list. */
export function VisitsPage() {
  const { db } = useLiveWorkspace();
  const { user } = useAuth();
  const scope = getAccessScope(db, user?.id ?? "");
  const [day, setDay] = useState(today());
  const [rep, setRep] = useState("all");
  const { data: visits = [], isLoading, error } = useVisitsForDay(day);
  const isRep = scope.user.role === "sales_rep";
  const name = (id: string) => db.users.find((u) => u.id === id)?.name ?? "Unknown";
  const customer = (id: string) => db.customers.find((c) => c.id === id)?.name ?? "Customer";

  const reps = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of visits) counts.set(v.repId, (counts.get(v.repId) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [visits]);
  const rows = visits.filter((v) => rep === "all" || v.repId === rep);
  const orders = rows.filter((v) => v.outcome === "order_taken").length;

  return (
    <div>
      <PageHeader title="Visits" actions={
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input type="date" aria-label="Day" value={day} max={today()} onChange={(e) => setDay(e.target.value || today())} className="sm:w-44" />
          {!isRep && <FilterSelect label="Rep" className="w-full sm:w-48" value={rep} onChange={setRep}
            options={[{ value: "all", label: "All reps" }, ...reps.map(([id]) => ({ value: id, label: name(id) }))]} />}
        </div>} />
      <DataGate isLoading={isLoading} error={error}>
        <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <MetricCard icon={MapPin} tone="brand" label="Visits" value={String(rows.length)} />
          <MetricCard icon={ShoppingBag} tone="success" label="Orders taken" value={String(orders)} />
          <MetricCard icon={RouteIcon} tone="violet" label="Reps out" value={String(rep === "all" ? reps.length : 1)} />
          <MetricCard icon={Clock} tone="warning" label="Still checked in" value={String(rows.filter((v) => !v.checkOutAt).length)} />
        </div>
        {!isRep && reps.length > 0 && (
          <Panel title="By rep" className="mb-5">
            <ul className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {reps.map(([id, n]) => (
                <li key={id}>
                  <button type="button" onClick={() => setRep(rep === id ? "all" : id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${rep === id ? "border-primary bg-primary/10" : "border-border hover:bg-muted"}`}>
                    <span className="truncate font-medium">{name(id)}</span>
                    <span className="text-lg font-bold tabular-nums">{n}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title="Timeline" className="overflow-hidden">
          {rows.length ? (
            <ul className="divide-y divide-border">
              {rows.map((v) => {
                const m = minutes(v.checkInAt, v.checkOutAt);
                return (
                  <li key={v.id} className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-start gap-3 px-5 py-3">
                    <span className="pt-0.5 text-sm font-bold tabular-nums">{time(v.checkInAt)}</span>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{customer(v.customerId)}</p>
                      <p className="truncate text-caption text-muted-foreground">
                        {!isRep && `${name(v.repId)} · `}
                        {v.checkOutAt ? `${time(v.checkOutAt)} · ${m} min` : "Checked in"}
                        {v.lat == null && " · no location"}
                      </p>
                      {v.note && <p className="mt-1 text-caption">{v.note}</p>}
                    </div>
                    <span className={`status ${v.outcome === "order_taken" ? "status-success" : v.outcome === "follow_up" ? "status-warning" : v.outcome ? "" : "status-violet"}`}>
                      {v.outcome ? outcomeLabel[v.outcome] : "Open"}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={MapPin} title="No visits this day." />
          )}
        </Panel>
      </DataGate>
    </div>
  );
}
