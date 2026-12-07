/** Global filter bar state, read from and written to the URL of the current page. */
import { useNavigate, useRouterState, useSearch } from "@tanstack/react-router";
import { filterRange, parseGlobalFilters, previousRange, toReportArgs, validateGlobalSearch, type GlobalFilters } from "@/lib/dashboard-filters";
import { useTenant } from "@/hooks/use-tenant";
import { todayInTimezone } from "@/lib/type-adapters";

export function useBusinessToday() {
  const { data: tenant } = useTenant();
  return todayInTimezone(tenant?.timezone ?? "Africa/Lagos");
}

export function useGlobalFilters() {
  const raw = useSearch({ strict: false }) as Record<string, unknown>;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const today = useBusinessToday();
  const filters = parseGlobalFilters(raw);
  const range = filterRange(filters, today);
  const prev = previousRange(range);
  const set = (patch: { [K in keyof GlobalFilters]?: GlobalFilters[K] | undefined }) => {
    const next = { ...filters, ...patch };
    for (const k of Object.keys(patch) as (keyof GlobalFilters)[]) if (patch[k] === undefined) delete next[k];
    void navigate({ to: pathname === "/reports" ? "/reports" : "/", search: validateGlobalSearch(next as Record<string, unknown>), replace: true });
  };
  return { filters, range, prev, today, args: toReportArgs(filters, range), prevArgs: toReportArgs(filters, prev), set };
}
