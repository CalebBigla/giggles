/**
 * Demo refresh: adds TODAY's activity to the demo business, so every role opens
 * the app to a realistic day. Run it once before a demo: `npm run demo:refresh`.
 *
 * Every row goes through the app's own database functions, signed in as the right
 * person, so all rules (stock, approvals, ledger) apply exactly as in real use:
 *   - reps visit customers, take orders and record customer payments;
 *   - the storekeeper fulfils most orders (some stay waiting) and makes a counter sale;
 *   - one rep hands in cash to the manager (left for the manager to confirm);
 *   - the Owner tops up products that are running low and sets this month's
 *     targets if they are missing (copied from last month).
 *
 * Safe to run twice: if the demo reps already have visits today it stops.
 * Pass --force to add another round anyway.
 *
 * Needs, in .env.local: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
 * SUPABASE_SERVICE_ROLE_KEY and DEMO_PASSWORD. It only acts in the business the
 * demo accounts (*@giggles.demo) belong to.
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
const admin = createClient(URL, need("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});
const FORCE = process.argv.includes("--force");

const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const MONTH = TODAY.slice(0, 7);
const lagosDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date(iso));

// Same day, same numbers: the random choices are seeded by the date.
let seed = Number(TODAY.replaceAll("-", "")) + (FORCE ? Date.now() % 1000 : 0);
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const shuffle = <T>(a: T[]) => [...a].sort(() => rnd() - 0.5);
const uuid = () => crypto.randomUUID();
const done: Record<string, number> = {};
const tally = (k: string) => (done[k] = (done[k] ?? 0) + 1);

async function signIn(email: string): Promise<SupabaseClient> {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  for (let attempt = 1; ; attempt++) {
    const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
    if (!error) return c;
    // A dropped connection is worth another try; a wrong password is not.
    if (attempt === 3 || !/fetch failed|network|timeout/i.test(error.message))
      throw new Error(`Sign-in failed for ${email}: ${error.message}`);
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
}

/** The Owner has no demo password: mint a one-off sign-in link and use it straight away (no email is sent). */
async function signInOwner(email: string): Promise<SupabaseClient> {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(`Owner sign-in link: ${error.message}`);
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const v = await c.auth.verifyOtp({ type: "magiclink", token_hash: data.properties.hashed_token });
  if (v.error) throw new Error(`Owner sign-in: ${v.error.message}`);
  return c;
}

/** The API returns at most 1,000 rows per request: page through them all. */
type Row = Record<string, string | number | null>;
async function everyRow(table: string, cols: string, statuses: string[]): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from(table)
      .select(cols)
      .eq("tenant_id", tenant)
      .in("status", statuses)
      .order("id")
      .range(from, from + 999)
      .returns<Row[]>();
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

async function call<T = Record<string, unknown> & { id: string }>(
  c: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
): Promise<T | null> {
  let { data, error } = await c.rpc(fn, args);
  // A dropped connection: try again with the same arguments. The same idempotency
  // key means a write that did go through is not recorded twice.
  for (let attempt = 1; error && /fetch failed/i.test(error.message) && attempt <= 2; attempt++) {
    await new Promise((r) => setTimeout(r, 2000 * attempt));
    ({ data, error } = await c.rpc(fn, args));
  }
  if (error) {
    console.log(`  skipped ${fn}: ${error.message}`);
    return null;
  }
  return data as T;
}

// ---- who is who (demo accounts only) ----
const { data: staff, error: staffErr } = await admin
  .from("users")
  .select("id, email, role, tenant_id, status, first_name")
  .like("email", "%@giggles.demo")
  .eq("status", "active");
if (staffErr) throw staffErr;
const reps = staff!.filter((u) => u.role === "sales_rep");
const store = staff!.find((u) => u.role === "storekeeper");
const manager = staff!.find((u) => u.role === "manager");
if (!reps.length || !store || !manager)
  throw new Error("Demo accounts not found. Load the demo data first (see README).");
const tenant = manager.tenant_id as string;
const { data: ownerRow } = await admin
  .from("users")
  .select("email")
  .eq("tenant_id", tenant)
  .eq("role", "owner")
  .eq("status", "active")
  .limit(1)
  .single();
if (!ownerRow) throw new Error("The demo business has no active Owner.");

// ---- already done today? ----
const { data: todays } = await admin
  .from("customer_visits")
  .select("id, check_in_at")
  .in(
    "rep_id",
    reps.map((r) => r.id),
  )
  .gte("check_in_at", new Date(Date.now() - 36 * 3600 * 1000).toISOString());
if (!FORCE && (todays ?? []).some((v) => lagosDay(v.check_in_at) === TODAY)) {
  console.log(
    `The demo already has activity for ${TODAY}. Nothing added (use --force to add more).`,
  );
  process.exit(0);
}

console.log(`Adding demo activity for ${TODAY}…`);
const owner = await signInOwner(ownerRow.email);
const S: Record<string, SupabaseClient> = {
  store: await signIn(store.email),
  manager: await signIn(manager.email),
};
for (const r of reps) S[r.id] = await signIn(r.email);

const { data: branch } = await admin
  .from("branches")
  .select("id")
  .eq("tenant_id", tenant)
  .eq("status", "active")
  .limit(1)
  .single();
const { data: products } = await admin
  .from("products")
  .select("id, sku, unit_price, status")
  .eq("tenant_id", tenant)
  .eq("status", "active");
const price = (id: string) => Number(products!.find((p) => p.id === id)?.unit_price ?? 0);

// ---- 1. Owner: top up anything running low, so today's orders can be fulfilled ----
const { data: stock } = await admin
  .from("inventory_records")
  .select("product_id, quantity_on_hand, quantity_reserved")
  .eq("branch_id", branch!.id);
const available = new Map(
  (stock ?? []).map((s) => [s.product_id, s.quantity_on_hand - s.quantity_reserved]),
);
for (const p of products!) {
  if ((available.get(p.id) ?? 0) >= 150) continue;
  const qty = p.sku.endsWith("-CTN") ? 120 : p.sku.includes("MINI") ? 400 : 600;
  const r = await call(owner, "add_stock", {
    p_branch_id: branch!.id,
    p_product_id: p.id,
    p_quantity: qty,
    p_note: `Delivery ${TODAY}`,
    p_batch_number: `DEMO-${TODAY}`,
    p_expiry_date: `${Number(TODAY.slice(0, 4)) + 2}-${TODAY.slice(5, 7)}-28`,
    p_emergency: false,
    p_emergency_reason: null,
    p_idempotency_key: uuid(),
  });
  if (r) {
    available.set(p.id, (available.get(p.id) ?? 0) + qty);
    tally("stock top-ups");
  }
}

// ---- 2. Owner: this month's rep targets, copied from last month when missing ----
const { data: targets } = await admin
  .from("targets")
  .select("user_id, month, amount")
  .eq("tenant_id", tenant)
  .not("user_id", "is", null);
for (const r of reps) {
  if (targets!.some((t) => t.user_id === r.id && t.month === MONTH)) continue;
  const last = targets!
    .filter((t) => t.user_id === r.id)
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  if (
    last &&
    (await call(owner, "create_target", {
      p_rep_id: r.id,
      p_month: MONTH,
      p_amount: Number(last.amount),
    }))
  )
    tally("targets set");
}

// ---- 3. Reps: visits, orders, customer payments ----
const { data: customers } = await admin
  .from("customers")
  .select("id, name, channel, assigned_rep_id")
  .eq("tenant_id", tenant)
  .eq("status", "active");
// Where each customer is: the spot of their most recent visit (visits record GPS).
const { data: spots } = await admin
  .from("customer_visits")
  .select("customer_id, check_in_lat, check_in_lng")
  .eq("tenant_id", tenant)
  .order("check_in_at", { ascending: false })
  .limit(1000);
const where = (id: string) => {
  const s = spots?.find((x) => x.customer_id === id && x.check_in_lat != null);
  return s
    ? { lat: Number(s.check_in_lat), lng: Number(s.check_in_lng) }
    : { lat: 6.5244, lng: 3.3792 };
};
const sellable = products!.filter((p) => !p.sku.endsWith("-CTN"));
const orders: { id: string; rep: string; value: number }[] = [];

for (const rep of reps) {
  // A visit left open (the rep was "still at the customer" last time) blocks a new
  // check-in: close it first, as the rep would.
  const { data: open } = await admin
    .from("customer_visits")
    .select("id, customer_id")
    .eq("rep_id", rep.id)
    .is("check_out_at", null);
  for (const v of open ?? []) {
    const at = where(v.customer_id);
    if (
      await call(S[rep.id]!, "check_out_visit", {
        p_visit_id: v.id,
        p_lat: at.lat,
        p_lng: at.lng,
        p_outcome: "follow_up",
        p_note: "Closed at the start of the next round",
        p_client_time: null,
        p_idempotency_key: uuid(),
      })
    )
      tally("open visits closed");
  }
  const mine = shuffle(customers!.filter((c) => c.assigned_rep_id === rep.id)).slice(0, int(3, 5));
  for (const [i, c] of mine.entries()) {
    const at = where(c.id);
    const visit = await call(S[rep.id]!, "check_in_visit", {
      p_customer_id: c.id,
      p_lat: at.lat + (rnd() - 0.5) * 0.0008,
      p_lng: at.lng + (rnd() - 0.5) * 0.0008,
      p_accuracy: int(8, 35),
      p_client_time: null,
      p_idempotency_key: uuid(),
    });
    if (!visit) continue;
    tally("visits");
    if (i === mine.length - 1 && rnd() < 0.5) continue; // still with this customer
    const order = rnd() < (c.channel === "modern_trade" ? 0.5 : 0.65);
    const outcome = order ? "order_taken" : rnd() < 0.5 ? "follow_up" : "no_order";
    await call(S[rep.id]!, "check_out_visit", {
      p_visit_id: visit.id,
      p_lat: at.lat,
      p_lng: at.lng,
      p_outcome: outcome,
      p_note: outcome === "follow_up" ? "Call back later this week" : null,
      p_client_time: null,
      p_idempotency_key: uuid(),
    });
    if (!order) continue;
    const items = shuffle(sellable)
      .slice(0, int(2, 4))
      .map((p) => {
        const base = p.sku.startsWith("GWP")
          ? int(6, 24)
          : p.sku.includes("MINI")
            ? int(5, 20)
            : int(2, 8);
        return {
          product_id: p.id,
          quantity: base * (c.channel === "modern_trade" ? 3 : 1),
          is_promo: false,
          discount_type: null,
          discount_value: null,
        };
      })
      .filter((it) => (available.get(it.product_id) ?? 0) >= it.quantity);
    if (!items.length) continue;
    const o = await call(S[rep.id]!, "place_customer_order", {
      p_customer_id: c.id,
      p_items: items,
      p_note: null,
      p_idempotency_key: uuid(),
    });
    if (!o) continue;
    for (const it of items)
      available.set(it.product_id, (available.get(it.product_id) ?? 0) - it.quantity);
    tally("orders raised");
    orders.push({
      id: o.id,
      rep: rep.id,
      value: items.reduce((t, it) => t + it.quantity * price(it.product_id), 0),
    });
  }
}

// ---- 4. Storekeeper: fulfil most of today's orders; the rest wait for the demo ----
for (const o of orders) {
  if (rnd() < 0.35) continue;
  if (await call(S.store!, "fulfil_customer_order", { p_order_id: o.id }))
    tally("orders fulfilled");
}

// ---- 5. Reps: customers pay for earlier supplies (never more than they owe) ----
// What each customer owes: completed sales less payments not declined or voided.
const sold = await everyRow("sales", "customer_id, line_total, quantity, unit_price", [
  "completed",
]);
const paid = await everyRow("customer_payments", "customer_id, amount", [
  "submitted",
  "acknowledged",
  "confirmed",
]);
const balance = new Map<string, number>();
const add = (id: string | number | null, v: number) => {
  if (id) balance.set(String(id), (balance.get(String(id)) ?? 0) + v);
};
for (const s of sold)
  add(s.customer_id, Number(s.line_total ?? Number(s.quantity) * Number(s.unit_price)));
for (const p of paid) add(p.customer_id, -Number(p.amount));
const cashToday: Record<string, number> = {};
for (const rep of reps) {
  const debtors = shuffle(
    customers!.filter((c) => c.assigned_rep_id === rep.id && (balance.get(c.id) ?? 0) >= 5000),
  ).slice(0, int(1, 3));
  for (const c of debtors) {
    const owed = balance.get(c.id)!;
    const amount = Math.max(1000, Math.round((owed * (rnd() < 0.6 ? 1 : 0.5)) / 1000) * 1000);
    const method = c.channel === "modern_trade" || rnd() < 0.3 ? "transfer" : "cash";
    const row = await call(S[rep.id]!, "record_customer_payment", {
      p_customer_id: c.id,
      p_amount: Math.min(amount, owed),
      p_method: method,
      p_reference: method === "transfer" ? `TRF${int(100000, 999999)}` : null,
      p_payment_date: TODAY,
      p_order_id: null,
      p_note: null,
      p_idempotency_key: uuid(),
    });
    if (!row) continue;
    tally("customer payments");
    if (method === "cash") cashToday[rep.id] = (cashToday[rep.id] ?? 0) + Math.min(amount, owed);
  }
}

// ---- 6. One rep hands today's cash to the manager (waits for the manager to confirm) ----
const payer = reps.find((r) => (cashToday[r.id] ?? 0) > 0);
if (payer) {
  const r = await call(S[payer.id]!, "submit_payment", {
    p_payment_date: TODAY,
    p_cash_amount: cashToday[payer.id],
    p_transfer_amount: 0,
    p_transfer_reference: null,
    p_note: null,
    p_idempotency_key: uuid(),
  });
  if (r) tally("pay-ins to the manager");
}

// ---- 7. Storekeeper: a counter sale to a big-store customer with no rep ----
const counter = shuffle(customers!.filter((c) => !c.assigned_rep_id))[0];
if (counter) {
  const items = shuffle(products!.filter((p) => p.sku.endsWith("-CTN") || p.sku.startsWith("GWP")))
    .slice(0, int(2, 4))
    .map((p) => ({
      product_id: p.id,
      quantity: p.sku.startsWith("GWP") ? int(20, 60) : int(5, 15),
    }))
    .filter((it) => (available.get(it.product_id) ?? 0) >= it.quantity);
  if (items.length) {
    const rows = await call(S.store!, "record_warehouse_sale", {
      p_sale_date: TODAY,
      p_customer_id: counter.id,
      p_walk_in_name: null,
      p_walk_in_phone: null,
      p_items: items,
      p_idempotency_key: uuid(),
    });
    if (rows) tally("counter sales");
  }
}

console.log(`Done for ${TODAY}:`);
for (const [k, n] of Object.entries(done)) console.log(`  ${n} ${k}`);
if (!Object.keys(done).length)
  console.log("  nothing could be added (see the skipped lines above)");
