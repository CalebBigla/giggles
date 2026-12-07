/** Rep customer visits: check in / check out and the manager's daily view. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/auth-context";
import { callRpc, type PlannedRpcs, type VisitOutcome } from "@/lib/rpc";
import { handleSupabaseError } from "@/lib/supabase-helpers";

export type Visit = {
  id: string;
  customerId: string;
  repId: string;
  checkInAt: string;
  checkOutAt: string | null;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  outcome: VisitOutcome | null;
  note: string | null;
};

const visitKeys = {
  root: ["visits"] as const,
  day: (tenantId: string, day: string) => ["visits", tenantId, day] as const,
};

type VisitRow = {
  id: string; customer_id: string; rep_id: string; check_in_at: string; check_out_at: string | null;
  check_in_lat: number | null; check_in_lng: number | null; check_in_accuracy: number | null;
  outcome: string | null; note: string | null;
};
const toVisit = (r: VisitRow): Visit => ({
  id: r.id, customerId: r.customer_id, repId: r.rep_id, checkInAt: r.check_in_at, checkOutAt: r.check_out_at,
  lat: r.check_in_lat, lng: r.check_in_lng, accuracy: r.check_in_accuracy,
  outcome: (r.outcome as VisitOutcome | null) ?? null, note: r.note,
});

/** Visits that started on one calendar day (local time). RLS limits reps to their own. */
export function useVisitsForDay(day: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: visitKeys.day(user?.tenantId ?? "", day),
    enabled: !!user?.tenantId,
    queryFn: async (): Promise<Visit[]> => {
      const start = new Date(`${day}T00:00:00`);
      const end = new Date(start.getTime() + 24 * 3600 * 1000);
      const { data, error } = await supabase.from("customer_visits").select("*")
        .gte("check_in_at", start.toISOString()).lt("check_in_at", end.toISOString())
        .order("check_in_at", { ascending: false });
      if (error) handleSupabaseError(error);
      return (data ?? []).map((r) => toVisit(r as VisitRow));
    },
  });
}

/** The signed-in rep's open visit, if any. */
export function useOpenVisit() {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...visitKeys.root, "open", user?.id ?? ""],
    enabled: !!user?.id,
    queryFn: async (): Promise<Visit | null> => {
      const { data, error } = await supabase.from("customer_visits").select("*")
        .eq("rep_id", user!.id).is("check_out_at", null).limit(1).maybeSingle();
      if (error) handleSupabaseError(error);
      return data ? toVisit(data as VisitRow) : null;
    },
  });
}

function useVisitMutation<N extends "check_in_visit" | "check_out_visit">(name: N) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: PlannedRpcs[N]) => toVisit((await callRpc(name, args)) as VisitRow),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: visitKeys.root }),
  });
}
export const useCheckIn = () => useVisitMutation("check_in_visit");
export const useCheckOut = () => useVisitMutation("check_out_visit");

/** Browser location, or nulls when the user refuses or the device cannot tell. */
export function currentPosition(): Promise<{ lat: number | null; lng: number | null; accuracy: number | null; denied: boolean }> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve({ lat: null, lng: null, accuracy: null, denied: true });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, denied: false }),
      () => resolve({ lat: null, lng: null, accuracy: null, denied: true }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });
}

/** Visits that started between two business dates (inclusive). RLS limits reps to their own. */
export function useVisitsInRange(from: string, to: string, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...visitKeys.root, "range", user?.tenantId ?? "", from, to],
    enabled: enabled && !!user?.tenantId,
    queryFn: async (): Promise<Visit[]> => {
      const start = new Date(`${from}T00:00:00+01:00`);
      const end = new Date(new Date(`${to}T00:00:00+01:00`).getTime() + 24 * 3600 * 1000);
      const { data, error } = await supabase.from("customer_visits").select("*")
        .gte("check_in_at", start.toISOString()).lt("check_in_at", end.toISOString())
        .order("check_in_at", { ascending: false }).limit(5000);
      if (error) handleSupabaseError(error);
      return (data ?? []).map((r) => toVisit(r as VisitRow));
    },
  });
}
