/**
 * One-off: add Nnaemaka, the demo Accountant, to the demo business (Phase 3).
 * Run once after migrations 0063 and 0064 are applied: `npm run demo:accountant`.
 *
 * Goes through the app's own path: the Owner invites them as Accountant (only the
 * Owner may), then the account is created carrying the invite, so the database
 * gives it the role. If the earlier demo Accountant (Emma, emma.accounts@giggles.demo)
 * exists, that account is renamed in place instead, so its history stays. Safe to run twice.
 *
 * Needs, in .env.local: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
 * SUPABASE_SERVICE_ROLE_KEY and DEMO_PASSWORD (the password, as for the other
 * demo staff).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Missing ${k} (add it to .env.local)`);
  return v;
};
const URL = need("SUPABASE_URL");
const ANON = need("SUPABASE_PUBLISHABLE_KEY");
const PASSWORD = need("DEMO_PASSWORD");
const admin = createClient(URL, need("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const ACCOUNTANT = { first: "Nnaemaka", last: "Nwosu", email: "nnaemaka.accounts@giggles.demo", phone: "08031234506" };
const OLD_EMAIL = "emma.accounts@giggles.demo";

/** The Owner has no demo password: mint a one-off sign-in link and use it straight away (no email is sent). */
async function signInOwner(email: string): Promise<SupabaseClient> {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(`Owner sign-in link: ${error.message}`);
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const v = await c.auth.verifyOtp({ type: "magiclink", token_hash: data.properties.hashed_token });
  if (v.error) throw new Error(`Owner sign-in: ${v.error.message}`);
  return c;
}

const { data: existing } = await admin.from("users").select("id, role, status").eq("email", ACCOUNTANT.email).maybeSingle();
if (existing) {
  console.log(`Nnaemaka already exists (${existing.role}, ${existing.status}). Nothing to do.`);
  process.exit(0);
}

// The earlier demo Accountant: rename the same account (sign-in email and profile).
const { data: old } = await admin.from("users").select("id").eq("email", OLD_EMAIL).maybeSingle();
if (old) {
  const a = await admin.auth.admin.updateUserById(old.id as string, {
    email: ACCOUNTANT.email,
    email_confirm: true,
    user_metadata: { first_name: ACCOUNTANT.first, last_name: ACCOUNTANT.last },
  });
  if (a.error) throw new Error(`Rename sign-in: ${a.error.message}`);
  const p = await admin
    .from("users")
    .update({ email: ACCOUNTANT.email, first_name: ACCOUNTANT.first, last_name: ACCOUNTANT.last })
    .eq("id", old.id as string);
  if (p.error) throw new Error(`Rename profile: ${p.error.message}`);
  console.log(`Renamed the demo Accountant to Nnaemaka (${ACCOUNTANT.email}). Same account, same history.`);
  process.exit(0);
}

const { data: manager } = await admin
  .from("users")
  .select("tenant_id")
  .eq("email", "akin.manager@giggles.demo")
  .maybeSingle();
if (!manager) throw new Error("Demo business not found (no akin.manager@giggles.demo). Load the demo data first.");
const { data: ownerRow } = await admin
  .from("users")
  .select("email")
  .eq("tenant_id", manager.tenant_id)
  .eq("role", "owner")
  .eq("status", "active")
  .limit(1)
  .single();
if (!ownerRow) throw new Error("The demo business has no active Owner.");

const owner = await signInOwner(ownerRow.email as string);
const { data: inv, error: invErr } = await owner.rpc("create_team_invite", {
  p_first_name: ACCOUNTANT.first,
  p_last_name: ACCOUNTANT.last,
  p_email: ACCOUNTANT.email,
  p_phone: ACCOUNTANT.phone,
  p_role: "accountant",
  p_idempotency_key: crypto.randomUUID(),
});
if (invErr) throw new Error(`Invite: ${invErr.message} (are migrations 0063 and 0064 applied?)`);

const u = await admin.auth.admin.createUser({
  email: ACCOUNTANT.email,
  password: PASSWORD,
  email_confirm: true,
  user_metadata: { team_invite_id: inv.id, team_invite_token_hash: inv.tokenHash, first_name: ACCOUNTANT.first, last_name: ACCOUNTANT.last },
});
if (u.error) throw new Error(`${ACCOUNTANT.email}: ${u.error.message}`);

const { data: row } = await admin.from("users").select("role, status").eq("id", u.data.user!.id).single();
console.log(`Nnaemaka added: ${row?.role}, ${row?.status}. Sign in as ${ACCOUNTANT.email} with the demo password, or switch from the Owner's account menu.`);
