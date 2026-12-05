import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import type { Database } from "@/integrations/supabase/types";
import { DEMO_ACCOUNTS, maySwitchDemoAccount, type DemoIdentity, type DemoOwnerMarker } from "./demo-switch-policy";
import { verifyDemoMarker } from "./demo-switch-marker.server";

export const DEMO_OWNER_COOKIE = "__Host-giggles-demo-owner";
type AuthContext = { supabase: SupabaseClient<Database>; userId: string; claims: Record<string, unknown> };

export async function authorizeDemoSwitch(context: AuthContext) {
  const secret = process.env['DEMO_SWITCH_SIGNING_SECRET'];
  if (!secret) return null;
  const sessionId = context.claims['session_id'];
  if (typeof sessionId !== "string") return null;
  const bearer = getRequestHeader("authorization")?.slice(7);
  if (!bearer) return null;
  // Revalidate the real account, including revoked/deleted users, not only its JWT signature.
  const verified = await context.supabase.auth.getUser(bearer);
  if (verified.error || verified.data.user?.id !== context.userId) return null;
  const profile = await context.supabase.from("users").select("id, tenant_id, email, role, status").eq("id", context.userId).maybeSingle();
  const role = await context.supabase.rpc("get_user_role");
  if (profile.error || !profile.data || role.error || profile.data.role !== role.data) return null;
  const row = profile.data;
  const caller: DemoIdentity = { id: row.id, tenantId: row.tenant_id, email: row.email, role: role.data, active: row.status === "active", sessionId };
  const marker = await verifyDemoMarker(getCookie(DEMO_OWNER_COOKIE), secret);
  if (!maySwitchDemoAccount(true, caller, marker, Date.now())) return null;
  const ownerId = caller.role === "owner" ? caller.id : marker?.ownerId;
  if (!ownerId) return null;
  // Privileged work starts only after the real Owner / signed-session proof is verified above.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const owner = await supabaseAdmin.from("users").select("id, tenant_id, email, role, status").eq("id", ownerId).maybeSingle();
  if (owner.error || !owner.data || owner.data.role !== "owner" || owner.data.status !== "active" || owner.data.tenant_id !== caller.tenantId) return null;
  return { caller, owner: owner.data, marker, secret, supabaseAdmin };
}

/** Separate, non-persisting public-key client: verifying a magic link never mutates the shared admin client. */
export function createDemoSessionClient() {
  const url = process.env['SUPABASE_URL'];
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) throw new Error("Testing sign-in is unavailable");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
}

export function sessionIdFromVerifiedToken(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const claims = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/"))) as Record<string, unknown>;
    return typeof claims['session_id'] === "string" ? claims['session_id'] : null;
  } catch { return null; }
}

export function demoAccountLabel(email: string, ownerEmail: string) {
  return email.toLowerCase() === ownerEmail.toLowerCase() ? "Owner" : DEMO_ACCOUNTS.find((account) => account.email === email.toLowerCase())?.label ?? "Demo account";
}

export type AuthorizedDemoSwitch = NonNullable<Awaited<ReturnType<typeof authorizeDemoSwitch>>>;
export type { DemoOwnerMarker };