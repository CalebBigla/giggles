/**
 * One-off: add Emma, the demo Accountant, to the demo business (Phase 3).
 * Run once after migration 0063 is applied: `npm run demo:accountant`.
 *
 * Goes through the app's own path: the Owner invites her as Accountant (only the
 * Owner may), then her account is created carrying the invite, so the database
 * gives her the role. Safe to run twice: it stops if she already exists.
 *
 * Needs, in .env.local: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
 * SUPABASE_SERVICE_ROLE_KEY and DEMO_PASSWORD (her password, as for the other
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

const EMMA = { first: "Emma", last: "Nwosu", email: "emma.accounts@giggles.demo", phone: "08031234506" };

/** The Owner has no demo password: mint a one-off sign-in link and use it straight away (no email is sent). */
async function signInOwner(email: string): Promise<SupabaseClient> {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(`Owner sign-in link: ${error.message}`);
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const v = await c.auth.verifyOtp({ type: "magiclink", token_hash: data.properties.hashed_token });
  if (v.error) throw new Error(`Owner sign-in: ${v.error.message}`);
  return c;
}

const { data: existing } = await admin.from("users").select("id, role, status").eq("email", EMMA.email).maybeSingle();
if (existing) {
  console.log(`Emma already exists (${existing.role}, ${existing.status}). Nothing to do.`);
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
  p_first_name: EMMA.first,
  p_last_name: EMMA.last,
  p_email: EMMA.email,
  p_phone: EMMA.phone,
  p_role: "accountant",
  p_idempotency_key: crypto.randomUUID(),
});
if (invErr) throw new Error(`Invite: ${invErr.message} (is migration 0063 applied?)`);

const u = await admin.auth.admin.createUser({
  email: EMMA.email,
  password: PASSWORD,
  email_confirm: true,
  user_metadata: { team_invite_id: inv.id, team_invite_token_hash: inv.tokenHash, first_name: EMMA.first, last_name: EMMA.last },
});
if (u.error) throw new Error(`${EMMA.email}: ${u.error.message}`);

const { data: row } = await admin.from("users").select("role, status").eq("id", u.data.user!.id).single();
console.log(`Emma added: ${row?.role}, ${row?.status}. Sign in as ${EMMA.email} with the demo password, or switch to her from the Owner's account menu.`);
