/**
 * Supabase Authentication Service
 *
 * Auth (Supabase) and authorization (Giggles `users` profile) are kept separate:
 *   - Authentication = "does this person have a valid Supabase account?"
 *   - Authorization = "is this person an ACTIVE Giggles user, and what
 *     organization/role/branch can they access?" (read from the public.users profile)
 *
 * Owner registration: supabase.auth.signUp with user_metadata.is_owner = true. The
 * handle_new_user() trigger (migration 20260118010000) creates the tenant + owner
 * profile (status='active') in the same transaction. No pre-existing row is required.
 *
 * Staff onboarding: the auth account is created by the onboarding form's submit step
 * (see onboarding-service). handle_new_user() creates a PENDING profile linked to the
 * onboarding. The owner activates it via approve_onboarding() (status -> 'active').
 *
 * Sign-in is refused when the profile status is not 'active' (pending / rejected /
 * inactive / suspended), so an unapproved staff member cannot reach the app.
 */
import { supabase } from "@/lib/supabase";
import { appUrl } from "@/lib/app-url";
import { clearRecoveryPending } from "@/lib/password-recovery";
import type { Database } from "@/types/database.types";

type AuditArgs = Database["public"]["Functions"]["create_audit_log"]["Args"];

async function writeAuditBestEffort(action: string, params: AuditArgs) {
  try {
    const { error } = await supabase.rpc("create_audit_log", params);
    if (error) console.warn(`[AUDIT] ${action} log failed`, error);
  } catch (error) {
    console.warn(`[AUDIT] ${action} log failed`, error);
  }
}

export type AuthResult<T = true> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/** Password rules (min 8 chars, letters + numbers). */
export const passwordProblem = (pw: string) =>
  pw.length < 8 || !/[0-9]/.test(pw) || !/[a-z]/i.test(pw)
    ? "At least 8 characters with letters and numbers"
    : null;

/**
 * Does an owner account already exist? Anon cannot read `users` through RLS, so this
 * calls a public SECURITY DEFINER helper. Used by the login page to decide whether to
 * show "Sign in" or "Create owner account".
 */
export async function ownerHasAccount(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("owner_account_exists");
    if (error) {
      // Fall back to assuming an owner exists so we don't accidentally open sign-up.
      console.error("owner_account_exists failed", error);
      return true;
    }
    return !!data;
  } catch {
    return true;
  }
}

export interface OwnerSignupInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  orgName: string;
  orgLegalName?: string;
  orgPhone?: string;
}

/**
 * Sign up the FIRST owner. The handle_new_user trigger creates the tenant + owner
 * profile (status='active'). After this, sign-up is closed — staff join by invite only.
 */
export async function signUpOwner(input: OwnerSignupInput): Promise<AuthResult<{ confirmationRequired: boolean }>> {
  try {
    const ownerExists = await ownerHasAccount();
    if (ownerExists) {
      return { ok: false, error: "Sign-up is closed. Staff join through an onboarding link." };
    }
    const pwProblem = passwordProblem(input.password);
    if (pwProblem) return { ok: false, error: pwProblem };

    const email = input.email.trim().toLowerCase();
    const { data, error } = await supabase.auth.signUp({
      email,
      password: input.password,
      options: {
        emailRedirectTo: appUrl("/login?confirmed=1"),
        data: {
          is_owner: true,
          first_name: input.firstName.trim(),
          last_name: input.lastName.trim(),
          org_name: input.orgName.trim(),
          org_legal_name: input.orgLegalName?.trim() || input.orgName.trim(),
          org_phone: input.orgPhone?.trim() || "",
        },
      },
    });

    if (error) return { ok: false, error: error.message };
    if (!data.user) return { ok: false, error: "Failed to create account." };

    // If email confirmation is required on the project, no session is returned.
    if (!data.session) {
      return {
        ok: true,
        data: { confirmationRequired: true },
      };
    }

    // Audit log via the real create_audit_log signature.
    await writeAuditBestEffort("Owner signup", {
      p_tenant_id: data.user.id, // placeholder; the trigger created the real tenant — re-fetched on next load
      p_actor_id: data.user.id,
      p_action: "Owner account created",
      p_subject: `${input.firstName} ${input.lastName} · ${email}`,
      p_entity: "team_member",
      p_entity_id: data.user.id,
    });

    return { ok: true, data: { confirmationRequired: false } };
  } catch (err) {
    console.error("Owner signup error", err);
    return { ok: false, error: err instanceof Error ? err.message : "Signup failed" };
  }
}

/** Wrong passwords allowed per email before sign-in is locked (see migration 20261109100000). */
export const MAX_LOGIN_ATTEMPTS = 5;

function lockedMessage(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Too many wrong passwords. Sign-in for this email is locked — try again in ${minutes} minute${minutes === 1 ? "" : "s"}, or reset your password.`;
}

/**
 * The lock is checked and counted in the database so it holds across browsers and
 * devices. If the check itself fails (network, or the migration is not applied yet),
 * sign-in still goes ahead: Supabase Auth's own rate limits remain in place.
 */
async function loginLockSeconds(email: string): Promise<number> {
  try {
    const { data, error } = await supabase.rpc("login_attempt_status", { p_email: email });
    if (error) { console.warn("[AUTH] login attempt check failed", error); return 0; }
    return typeof data === "number" ? data : 0;
  } catch (error) {
    console.warn("[AUTH] login attempt check failed", error);
    return 0;
  }
}

async function recordLoginFailure(email: string): Promise<string> {
  try {
    const { data, error } = await supabase.rpc("record_login_failure", { p_email: email });
    const row = Array.isArray(data) ? data[0] : null;
    if (error || !row) return "Wrong email or password.";
    if (row.locked_seconds > 0) return lockedMessage(row.locked_seconds);
    return `Wrong email or password. ${row.attempts_left} attempt${row.attempts_left === 1 ? "" : "s"} left before sign-in is locked for 15 minutes.`;
  } catch {
    return "Wrong email or password.";
  }
}

/**
 * Sign in with email + password. Authentication is Supabase; authorization is the
 * public.users profile. Refuses sign-in unless the profile status is 'active'.
 * After MAX_LOGIN_ATTEMPTS wrong passwords for an email within 15 minutes, that email
 * is locked for 15 minutes.
 */
export async function signIn(email: string, password: string): Promise<AuthResult> {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const lockSeconds = await loginLockSeconds(normalizedEmail);
    if (lockSeconds > 0) return { ok: false, error: lockedMessage(lockSeconds) };

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (authError) {
      const code = (authError as { code?: string }).code;
      if (code === "email_not_confirmed") {
        return { ok: false, error: "Confirm your email before signing in. Check your inbox for the confirmation link." };
      }
      if (authError.status === 429 || code === "over_request_rate_limit") {
        return { ok: false, error: "Too many sign-in attempts from this network. Wait a few minutes and try again." };
      }
      if (code === "invalid_credentials" || authError.status === 400) {
        return { ok: false, error: await recordLoginFailure(normalizedEmail) };
      }
      return { ok: false, error: "We couldn't sign you in. Check your connection and try again." };
    }
    if (!authData.user) return { ok: false, error: "Failed to sign in." };
    // Signing in with a password ends any unfinished password reset in this browser.
    clearRecoveryPending();

    // Right password: the wrong-password count for this email starts again.
    const { error: clearError } = await supabase.rpc("clear_login_failures");
    if (clearError) console.warn("[AUTH] clearing login attempts failed", clearError);

    // The profile id IS the auth user id (users.id references auth.users(id)).
    const { data: profile, error: profileError } = await supabase
      .from("users")
      .select("id, status, role, tenant_id")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (profileError || !profile) {
      await supabase.auth.signOut();
      return { ok: false, error: "Your account is not part of an organization. Ask your owner for an invite." };
    }

    if (profile.status === "pending") {
      // Tell the member when the owner sent their form back for corrections.
      const { data: onb } = await supabase
        .from("onboardings")
        .select("correction_note")
        .eq("user_id", profile.id)
        .maybeSingle();
      await supabase.auth.signOut();
      if (onb?.correction_note)
        return { ok: false, error: `The Owner asked you to correct your onboarding form: "${onb.correction_note}". Open the new link the Owner sent you to update it.` };
      return { ok: false, error: "Your account is waiting for the Owner to confirm it. You can sign in once it is confirmed." };
    }
    if (profile.status === "rejected") {
      await supabase.auth.signOut();
      return { ok: false, error: "Your onboarding was declined. Contact the Owner." };
    }
    if (profile.status === "suspended") {
      await supabase.auth.signOut();
      return { ok: false, error: "This account has been suspended. Contact the Owner." };
    }
    if (profile.status !== "active") {
      await supabase.auth.signOut();
      return { ok: false, error: "This account has been deactivated." };
    }

    // Audit the login (best-effort; the profile now exists so RLS allows it).
    await writeAuditBestEffort("Login", {
      p_tenant_id: profile.tenant_id,
      p_actor_id: profile.id,
      p_action: "Login",
      p_subject: "Signed in with email and password",
      p_entity: "session",
      p_entity_id: profile.id,
    });

    return { ok: true, data: true };
  } catch (err) {
    console.error("Sign in error", err);
    return { ok: false, error: err instanceof Error ? err.message : "Sign in failed" };
  }
}

/** Sign out the current user. */
export async function signOut(userId?: string): Promise<void> {
  try {
    if (userId) {
      // Best-effort audit; ignore errors.
      const { data: { session } } = await supabase.auth.getSession();
      const tenantId = (session?.user as any)?.user_metadata?.tenant_id;
      await writeAuditBestEffort("Logout", {
        p_tenant_id: tenantId ?? userId,
        p_actor_id: userId,
        p_action: "Logout",
        p_subject: "Signed out",
        p_entity: "session",
        p_entity_id: userId,
      });
    }
    await supabase.auth.signOut();
  } catch (err) {
    console.error("Sign out error", err);
  } finally {
    clearRecoveryPending();
  }
}

/**
 * Request a password reset email. Always returns success (no account enumeration).
 */
export async function requestPasswordReset(email: string): Promise<AuthResult<null>> {
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: appUrl("/reset-password"),
    });
    if (error) console.error("Password reset request error", error);
    return { ok: true, data: null };
  } catch (err) {
    console.error("Password reset error", err);
    return { ok: true, data: null };
  }
}

/**
 * Wait for the session a password-reset email link opens. Supabase verifies the
 * link, then returns here with the session (or an error) in the URL, which the
 * client reads on load. Calls back once: ready, or the reason the link failed.
 */
export function watchRecoveryLink(done: (result: { ok: true } | { ok: false; error: string }) => void) {
  const params = new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`);
  const linkError = params.get("error_description") || params.get("error");
  let settled = false;
  const settle = (result: { ok: true } | { ok: false; error: string }) => {
    if (settled) return;
    settled = true;
    done(result);
  };
  if (linkError) {
    console.error("[reset-password] link rejected", { code: params.get("error_code"), linkError });
    settle({ ok: false, error: params.get("error_code") === "otp_expired" ? "This reset link has expired or was already used." : linkError });
    return () => {};
  }
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || event === "INITIAL_SESSION")) settle({ ok: true });
  });
  void supabase.auth.getSession().then(({ data: { session } }) => { if (session) settle({ ok: true }); });
  const timer = window.setTimeout(() => settle({ ok: false, error: "This reset link is invalid or has expired." }), 8000);
  return () => { window.clearTimeout(timer); data.subscription.unsubscribe(); };
}

/** Reset password (the Supabase recovery flow already validated the token). */
export async function resetPassword(newPassword: string): Promise<AuthResult> {
  try {
    const pwProblem = passwordProblem(newPassword);
    if (pwProblem) return { ok: false, error: pwProblem };
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { ok: false, error: error.message };
    if (!data.user) return { ok: false, error: "Failed to reset password." };
    // The recovery session has done its job; sign in again with the new password.
    await supabase.auth.signOut();
    clearRecoveryPending();
    return { ok: true, data: true };
  } catch (err) {
    console.error("Password reset error", err);
    return { ok: false, error: err instanceof Error ? err.message : "Password reset failed" };
  }
}

/**
 * Signed-in password change. The current password is re-checked with Supabase
 * Auth first; the new password is then set on the auth account (never stored in
 * app tables) and an audit row is written.
 */
export async function changePassword(
  input: { current: string; next: string },
  profile: { id: string; email: string; tenantId: string },
): Promise<AuthResult> {
  try {
    const { error: checkError } = await supabase.auth.signInWithPassword({ email: profile.email, password: input.current });
    if (checkError) return { ok: false, error: "Your current password is incorrect." };
    const { error } = await supabase.auth.updateUser({ password: input.next });
    if (error) return { ok: false, error: error.message };
    await writeAuditBestEffort("Password changed", {
      p_tenant_id: profile.tenantId,
      p_actor_id: profile.id,
      p_action: "Password changed",
      p_subject: "Changed account password",
      p_entity: "session",
      p_entity_id: profile.id,
    });
    return { ok: true, data: true };
  } catch (err) {
    console.error("Password change error", err);
    return { ok: false, error: err instanceof Error ? err.message : "Password change failed" };
  }
}

export async function getCurrentUser() {
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

export async function getSession() {
  const { data: { session } } = await supabase.auth.getSession();
  return session;
}

export function onAuthStateChange(callback: (event: string, session: any) => void) {
  return supabase.auth.onAuthStateChange(callback);
}
