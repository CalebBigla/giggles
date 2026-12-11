import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, setCookie, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isEnabled } from "./features";
import { DEMO_ACCOUNTS, DEMO_MARKER_LIFETIME_SECONDS, isDemoSwitchTarget } from "./demo-switch-policy";

const disabledStatus = { enabled: false, canSwitch: false, testing: false, currentLabel: "", ownerEmail: "", accounts: [] as { email: string; label: string }[] };

export const getDemoSwitchStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    if (!isEnabled("demoRoleSwitcher")) return disabledStatus;
    const { authorizeDemoSwitch, demoAccountLabel } = await import("./demo-switch.server");
    const authorized = await authorizeDemoSwitch(context);
    if (!authorized) return { ...disabledStatus, enabled: true };
    const { owner, caller, supabaseAdmin } = authorized;
    const result = await supabaseAdmin.from("users").select("email, role").eq("tenant_id", owner.tenant_id)
      .eq("status", "active").in("email", DEMO_ACCOUNTS.map((account) => account.email)).limit(DEMO_ACCOUNTS.length);
    const accounts = [{ email: owner.email, label: "Owner" }, ...DEMO_ACCOUNTS.filter((account) => result.data?.some((row) => row.email === account.email && row.role === account.role)).map(({ email, label }) => ({ email, label }))];
    return { enabled: true, canSwitch: true, testing: caller.id !== owner.id, currentLabel: demoAccountLabel(caller.email, owner.email), ownerEmail: owner.email, accounts };
  });

export const switchDemoAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((targetEmail: unknown) => z.string().trim().email().max(200).transform((email) => email.toLowerCase()).parse(targetEmail))
  .handler(async ({ data: targetEmail, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    if (!isEnabled("demoRoleSwitcher")) return { ok: false as const, error: "Testing account switching is disabled" };
    const { authorizeDemoSwitch, createDemoSessionClient, sessionIdFromVerifiedToken, DEMO_OWNER_COOKIE } = await import("./demo-switch.server");
    const authorized = await authorizeDemoSwitch(context);
    if (!authorized) return { ok: false as const, error: "Forbidden" };
    const { caller, owner, marker, secret, supabaseAdmin } = authorized;
    if (targetEmail !== owner.email.toLowerCase() && !DEMO_ACCOUNTS.some((account) => account.email === targetEmail)) return { ok: false as const, error: "Forbidden" };
    const target = await supabaseAdmin.from("users").select("id, tenant_id, email, role, status").eq("tenant_id", owner.tenant_id).eq("email", targetEmail).maybeSingle();
    const row = target.data;
    if (target.error || !row || !isDemoSwitchTarget({ id: owner.id, tenantId: owner.tenant_id }, { id: row.id, tenantId: row.tenant_id, email: row.email, role: row.role ?? "", active: row.status === "active", sessionId: caller.sessionId })) return { ok: false as const, error: "Forbidden" };
    const switchId = crypto.randomUUID();
    const reserved = await supabaseAdmin.rpc("reserve_demo_account_switch", { p_owner_id: owner.id, p_caller_id: caller.id, p_target_id: row.id, p_idempotency_key: switchId });
    if (reserved.error) return { ok: false as const, error: reserved.error.message.includes("Switch limit reached") ? "Switch limit reached. Wait one minute and try again." : "Could not authorize this switch" };
    // The admin link is never sent to the browser, never emailed, and never changes a password.
    const link = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email: row.email });
    if (link.error || !link.data.properties?.hashed_token || link.data.user?.id !== row.id) return { ok: false as const, error: "Could not create the testing session" };
    const sessionClient = createDemoSessionClient();
    const verified = await sessionClient.auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties.hashed_token });
    const session = verified.data.session;
    if (verified.error || !session || session.user.id !== row.id) return { ok: false as const, error: "Could not verify the testing session" };
    const sessionId = sessionIdFromVerifiedToken(session.access_token);
    if (!sessionId) return { ok: false as const, error: "Could not verify the testing session" };
    const expiresAt = caller.role === "owner" ? Date.now() + DEMO_MARKER_LIFETIME_SECONDS * 1000 : marker?.expiresAt;
    if (!expiresAt || expiresAt <= Date.now()) return { ok: false as const, error: "Testing session expired. Sign in as the Owner again." };
    const { signDemoMarker } = await import("./demo-switch-marker.server");
    const signed = await signDemoMarker({ ownerId: owner.id, tenantId: owner.tenant_id, currentUserId: row.id, sessionId, expiresAt }, secret);
    const completed = await supabaseAdmin.rpc("complete_demo_account_switch", { p_idempotency_key: switchId });
    if (completed.error) return { ok: false as const, error: "Could not save the switch audit entry" };
    const cookieOptions = { httpOnly: true, secure: true, sameSite: "none" as const, partitioned: true, path: "/" };
    if (row.id === owner.id) deleteCookie(DEMO_OWNER_COOKIE, cookieOptions);
    else setCookie(DEMO_OWNER_COOKIE, signed, { ...cookieOptions, maxAge: Math.max(1, Math.floor((expiresAt - Date.now()) / 1000)) });
    // Only the normal real-user session reaches the browser; no admin key, link, password, or owner token is returned.
    return { ok: true as const, session: { access_token: session.access_token, refresh_token: session.refresh_token } };
  });