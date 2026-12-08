/**
 * Password-reset links must end on "Choose a new password", never inside the app.
 *
 * Supabase opens a reset link by signing the person in for that one purpose. If the
 * link comes back to the wrong page (for example the redirect address is not on
 * Supabase's allow list, so it falls back to the home page), the app would treat
 * that as a normal sign-in. To stop that, the link is noticed as soon as the page
 * loads, a flag is kept in this browser, and the app shows only the reset page
 * until a new password is saved, the person signs in again with a password, or
 * they sign out.
 */
import { STORAGE_KEYS } from "@/lib/storage-keys";

export const RESET_PASSWORD_PATH = "/reset-password";

/** Pages still open during a reset: the reset page, asking for a new link, and signing in with a password. */
export const RECOVERY_ALLOWED_PATHS = [RESET_PASSWORD_PATH, "/forgot-password", "/login"];

/** True when a URL is a Supabase password-recovery return (implicit or PKCE flow). */
export function isRecoveryUrl(search: string, hash: string): boolean {
  const params = new URLSearchParams(`${search.replace(/^\?/, "")}&${hash.replace(/^#/, "")}`);
  return params.get("type") === "recovery";
}

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function markRecoveryPending(): void {
  store()?.setItem(STORAGE_KEYS.passwordRecovery, String(Date.now()));
}

export function clearRecoveryPending(): void {
  store()?.removeItem(STORAGE_KEYS.passwordRecovery);
}

export function isRecoveryPending(): boolean {
  return !!store()?.getItem(STORAGE_KEYS.passwordRecovery);
}

/**
 * Run before the Supabase client is created: the client reads the link out of the
 * address bar and clears it, so this must look first.
 */
export function noticeRecoveryLink(): void {
  if (typeof window === "undefined") return;
  if (isRecoveryUrl(window.location.search, window.location.hash)) markRecoveryPending();
}
