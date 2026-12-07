/** Team invites: list, send (server function) and revoke. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/auth-context";
import { callRpc } from "@/lib/rpc";
import { handleSupabaseError } from "@/lib/supabase-helpers";
import { inviteTeamMember } from "@/lib/team-invites.functions";

export type TeamInvite = {
  id: string; firstName: string; lastName: string; email: string; phone: string | null; role: string;
  expiresAt: string; usedAt: string | null; revokedAt: string | null; createdAt: string;
};
const key = (tenantId: string) => ["team-invites", tenantId] as const;

export function useTeamInvites(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: key(user?.tenantId ?? ""),
    enabled: enabled && !!user?.tenantId,
    queryFn: async (): Promise<TeamInvite[]> => {
      const { data, error } = await supabase.from("team_invites").select("*").order("created_at", { ascending: false });
      if (error) handleSupabaseError(error);
      return (data ?? []).map((r) => ({
        id: r.id, firstName: r.first_name, lastName: r.last_name, email: r.email, phone: r.phone, role: r.role,
        expiresAt: r.expires_at, usedAt: r.used_at, revokedAt: r.revoked_at, createdAt: r.created_at,
      }));
    },
  });
}

export function useSendInvite() {
  const send = useServerFn(inviteTeamMember);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { firstName: string; lastName: string; email: string; phone: string; role: "manager" | "storekeeper" | "sales_rep"; idempotencyKey: string }) => {
      const r = await send({ data: { ...data, redirectTo: `${window.location.origin}/reset-password` } });
      if (!r.ok) throw new Error(r.error);
      return r;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["team-invites"] }),
  });
}

export function useRevokeInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (inviteId: string) => callRpc("revoke_team_invite", { p_invite_id: inviteId }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["team-invites"] }),
  });
}
