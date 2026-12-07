/**
 * Giggles ERP demo data. Every money and stock row is created by the app's own
 * database functions, signed in as the right person. The Owner acts through a
 * session minted by the platform (OWNER_SESSION_FILE); staff sign in with DEMO_PASSWORD.
 * Writes backdate.json: rows whose timestamps the functions stamp "now"; backdate.sql
 * (built from it) changes only those date/timestamp columns.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";

const URL = process.env.SUPABASE_URL!;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const PASSWORD = process.env.DEMO_PASSWORD!;

let seed = 20261202;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const uuid = () => crypto.randomUUID();
const ts = (d: string, h: number, m: number) => `${d}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+01:00`;
const backdate: { table: string; id: string; at: string; date?: string }[] = [];
const log = (...a: unknown[]) => console.log(...a);

async function signIn(email: string) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign in ${email}: ${error.message}`);
  return c;
}
function ownerSession() {
  const s = JSON.parse(readFileSync(process.env.OWNER_SESSION_FILE!, "utf8"));
  return createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${s.access_token}` } } });
}
async function rpc<T = any>(c: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await c.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as T;
}
async function tryRpc<T = any>(c: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T | null> {
  try { return await rpc<T>(c, name, args); } catch (e) { log("  skip", (e as Error).message); return null; }
}

type P = { name: string; sku: string; category: string; unit: string; price: number; threshold: number; opening: number; kind: "mini" | "jumbo" | "carton" | "wipes"; id?: string };
const sizes: [string, string, number, number, number][] = [
  ["Newborn", "NB", 84, 12500, 3200], ["Small", "S", 78, 13200, 3400], ["Medium", "M", 72, 14500, 3600],
  ["Large", "L", 64, 15800, 3800], ["XL", "XL", 56, 17000, 4000],
];
const products: P[] = [];
for (const [size, code, pcs, jumbo, mini] of sizes) {
  products.push({ name: `Giggles Comfort Dry ${size} Mini ${Math.round(pcs / 7)}pcs`, sku: `GCD-${code}-MINI`, category: size, unit: "pack", price: mini, threshold: 40, opening: code === "XL" ? 70 : 700, kind: "mini" });
  products.push({ name: `Giggles Comfort Dry ${size} Jumbo ${pcs}pcs`, sku: `GCD-${code}-JMB`, category: size, unit: "pack", price: jumbo, threshold: 60, opening: 1500, kind: "jumbo" });
  products.push({ name: `Giggles Comfort Dry ${size} Carton (4 × ${pcs}pcs)`, sku: `GCD-${code}-CTN`, category: size, unit: "carton", price: Math.round(jumbo * 3.85 / 500) * 500, threshold: 25, opening: code === "NB" ? 60 : 320, kind: "carton" });
}
for (const [size, code, pcs, price] of [["Medium", "M", 60, 15500], ["Large", "L", 54, 16500], ["XL", "XL", 48, 17000]] as const)
  products.push({ name: `Giggles Pants ${size} Jumbo ${pcs}pcs`, sku: `GPN-${code}-JMB`, category: "Pants", unit: "pack", price, threshold: 50, opening: code === "XL" ? 40 : 900, kind: "jumbo" });
products.push({ name: "Giggles Gentle Wipes 72 sheets", sku: "GWP-72", category: "Wipes", unit: "pack", price: 2000, threshold: 80, opening: 2500, kind: "wipes" });
products.push({ name: "Giggles Gentle Wipes 120 sheets", sku: "GWP-120", category: "Wipes", unit: "pack", price: 3500, threshold: 80, opening: 420, kind: "wipes" });

const staff = [
  { key: "manager", first: "Akin", last: "Adeyemi", email: "akin.manager@giggles.demo", phone: "08031234501", role: "manager" },
  { key: "store", first: "Damaris", last: "Okoro", email: "damaris.store@giggles.demo", phone: "08031234502", role: "storekeeper" },
  { key: "tunde", first: "Tunde", last: "Bakare", email: "tunde.rep@giggles.demo", phone: "08031234503", role: "sales_rep" },
  { key: "ngozi", first: "Ngozi", last: "Eze", email: "ngozi.rep@giggles.demo", phone: "08031234504", role: "sales_rep" },
  { key: "ibrahim", first: "Ibrahim", last: "Musa", email: "ibrahim.rep@giggles.demo", phone: "08031234505", role: "sales_rep" },
] as const;

type C = { name: string; contact: string; phone: string; address: string; channel: "modern_trade" | "general_trade"; by: "tunde" | "ngozi" | "ibrahim" | "store"; lat: number; lng: number; id?: string };
const C_ = (name: string, contact: string, address: string, channel: C["channel"], by: C["by"], lat: number, lng: number): C =>
  ({ name, contact, phone: `080${int(10000000, 99999999)}`, address, channel, by, lat, lng });
const customers: C[] = [
  C_("Hubmart Ikoyi", "Funmi Ajayi", "Awolowo Road, Ikoyi, Lagos", "modern_trade", "store", 6.4474, 3.4346),
  C_("Justrite Lekki", "Chinedu Obi", "Lekki-Epe Expressway, Lekki, Lagos", "modern_trade", "store", 6.4433, 3.4851),
  C_("Spar Lekki", "Grace Mensah", "Admiralty Way, Lekki Phase 1, Lagos", "modern_trade", "store", 6.4413, 3.4733),
  C_("Prince Ebeano Lekki", "Emeka Nwosu", "Chevron Drive, Lekki, Lagos", "modern_trade", "store", 6.4389, 3.5272),
  C_("Market Square Port Harcourt", "Ibiye George", "Trans-Amadi Road, Port Harcourt", "modern_trade", "store", 4.8156, 7.0498),
  C_("Sahad Stores Garki", "Aisha Bello", "Area 11, Garki, Abuja", "modern_trade", "ibrahim", 9.0321, 7.4915),
  C_("Sahad Stores Wuse", "Usman Lawal", "Aminu Kano Crescent, Wuse 2, Abuja", "modern_trade", "ibrahim", 9.0793, 7.4706),
  C_("Next Cash and Carry Abuja", "Halima Sani", "Kashim Ibrahim Way, Wuse, Abuja", "modern_trade", "ibrahim", 9.0723, 7.4813),
  C_("Mama Kemi Baby Store", "Kemi Adebayo", "Shop 14, Oshodi Market, Lagos", "general_trade", "tunde", 6.5536, 3.3437),
  C_("Alhaja Ronke Ventures", "Ronke Lawal", "Oshodi-Isolo Expressway, Oshodi, Lagos", "general_trade", "tunde", 6.5571, 3.3489),
  C_("Bisi & Sons Enterprises", "Bisi Ogunleye", "Ketu Market, Ketu, Lagos", "general_trade", "tunde", 6.5978, 3.3913),
  C_("God's Grace Provisions", "Segun Oladipo", "Mile 12 Market, Lagos", "general_trade", "tunde", 6.6084, 3.3986),
  C_("Iya Bose Wholesale", "Bose Afolabi", "Balogun Market, Lagos Island", "general_trade", "tunde", 6.4549, 3.3895),
  C_("Olumide Trading Co.", "Olumide Shittu", "Agege Market, Agege, Lagos", "general_trade", "tunde", 6.6189, 3.3253),
  C_("Chukwuma Baby Mart", "Chukwuma Okafor", "Idumota Market, Lagos Island", "general_trade", "tunde", 6.4602, 3.3876),
  C_("Blessed Hands Supermarket", "Yemisi Akande", "Ketu Ikosi Road, Ketu, Lagos", "general_trade", "tunde", 6.5961, 3.3874),
  C_("Ada Nwankwo Stores", "Ada Nwankwo", "Line 4, Onitsha Main Market, Onitsha", "general_trade", "ngozi", 6.1495, 6.7845),
  C_("Obiora & Brothers", "Obiora Ugwu", "Bridgehead, Onitsha Main Market", "general_trade", "ngozi", 6.1523, 6.7812),
  C_("Ifeoma Baby World", "Ifeoma Chukwu", "Ariaria International Market, Aba", "general_trade", "ngozi", 5.1069, 7.3483),
  C_("Uche Ventures Aba", "Uche Kalu", "Ariaria Market Road, Aba", "general_trade", "ngozi", 5.1092, 7.3511),
  C_("Mummy Tolu Provisions", "Tolu Ayeni", "Agege Motor Road, Agege, Lagos", "general_trade", "ngozi", 6.6152, 3.3301),
  C_("Nkechi Supermarket", "Nkechi Ibe", "Balogun Street, Lagos Island", "general_trade", "ngozi", 6.4561, 3.3912),
  C_("Emeka Wholesale Depot", "Emeka Okeke", "Mile 12 Market, Lagos", "general_trade", "ngozi", 6.6071, 3.3999),
  C_("Malam Garba Stores", "Garba Yusuf", "Wuse Market, Zone 5, Abuja", "general_trade", "ibrahim", 9.0617, 7.4677),
  C_("Fatima Baby Corner", "Fatima Abubakar", "Wuse Market, Abuja", "general_trade", "ibrahim", 9.0634, 7.4659),
  C_("Garki Family Store", "Musa Danladi", "Garki Model Market, Abuja", "general_trade", "ibrahim", 9.0378, 7.4871),
  C_("Hauwa Provisions", "Hauwa Ibrahim", "Garki Market Area 10, Abuja", "general_trade", "ibrahim", 9.0352, 7.4902),
  C_("Idumota Kiddies Hub", "Femi Balogun", "Idumota, Lagos Island", "general_trade", "ibrahim", 6.4598, 3.3869),
  C_("Oshodi Mega Traders", "Rasheed Alao", "Oshodi Market, Lagos", "general_trade", "ibrahim", 6.5551, 3.3452),
];

const TENANT = "d2a21746-730d-477a-82e1-1e7e945cafac";
const START = "2026-10-21";
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const days: string[] = [];
for (let d = new Date(START + "T12:00:00Z"); d.toISOString().slice(0, 10) <= TODAY; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
const dow = (d: string) => new Date(d + "T12:00:00Z").getUTCDay();

async function main() {
  const owner = ownerSession();
  log("today", TODAY);

  let { data: branch } = await owner.from("branches").select("*").eq("name", "Giggles Main Warehouse").maybeSingle();
  if (!branch) {
    const r = await owner.from("branches").insert({ tenant_id: TENANT, name: "Giggles Main Warehouse", code: "LOS-MAIN", location: "Lagos",
      address: "Plot 12, Oregun Industrial Estate, Ikeja, Lagos", phone: "08001234567", email: "warehouse@giggles.demo", status: "active" }).select().single();
    if (r.error) throw r.error; branch = r.data;
  }
  log("branch", branch!.id);

  // Staff through the invite path: invite row first; the account carries the invite id + hash
  const ids: Record<string, string> = {};
  for (const s of staff) {
    const { data: existing } = await admin.from("users").select("id").eq("email", s.email).maybeSingle();
    if (existing) { ids[s.key] = existing.id; continue; }
    const inv = await rpc(owner, "create_team_invite", { p_first_name: s.first, p_last_name: s.last, p_email: s.email, p_phone: s.phone, p_role: s.role, p_idempotency_key: uuid() });
    const u = await admin.auth.admin.createUser({ email: s.email, password: PASSWORD, email_confirm: true,
      user_metadata: { team_invite_id: inv.id, team_invite_token_hash: inv.tokenHash, first_name: s.first, last_name: s.last } });
    if (u.error) throw new Error(`${s.email}: ${u.error.message}`);
    ids[s.key] = u.data.user!.id;
  }
  const up = await owner.from("branches").update({ manager_id: ids.manager }).eq("id", branch!.id);
  if (up.error) throw up.error;
  log("staff", ids);
  if (process.env.STOP_AFTER_STAFF) return;
  const S: Record<string, SupabaseClient> = {};
  for (const s of staff) S[s.key] = await signIn(s.email);

  for (const p of products) {
    const row = await rpc(owner, "create_product", { p_name: p.name, p_sku: p.sku, p_category: p.category, p_unit: p.unit, p_unit_price: p.price,
      p_unit_cost: Math.round(p.price * (p.kind === "wipes" ? 0.7 : 0.78)), p_low_stock_threshold: p.threshold, p_description: null, p_product_type: "regular" });
    p.id = row.id;
    const appr = await rpc(owner, "add_stock", { p_branch_id: branch!.id, p_product_id: p.id, p_quantity: p.opening, p_note: "Opening stock",
      p_batch_number: null, p_expiry_date: p.sku === "GWP-120" ? "2027-02-28" : "2028-06-30", p_emergency: false, p_emergency_reason: null, p_idempotency_key: uuid() });
    backdate.push({ table: "approval", id: appr.id, at: ts("2026-10-20", 9, 0) });
  }
  log("products", products.length);

  for (const c of customers) {
    const row = await rpc(S[c.by], "create_customer", { p_name: c.name, p_contact_person: c.contact, p_phone: c.phone, p_email: null, p_address: c.address, p_channel: c.channel });
    c.id = row.id;
    backdate.push({ table: "customer", id: c.id!, at: ts("2026-10-20", 10, int(0, 59)) });
  }
  log("customers", customers.length);

  const reps = { tunde: { visits: [4, 6], conv: 0.72, size: 1.25 }, ngozi: { visits: [3, 5], conv: 0.58, size: 1.0 }, ibrahim: { visits: [2, 4], conv: 0.42, size: 0.85 } } as const;
  const repStock = (p: P) => p.kind !== "carton" && p.sku !== "GPN-XL-JMB" && p.sku !== "GCD-XL-MINI";
  const pendingPay: { due: string; by: string; customer: C; amount: number; method: "cash" | "transfer"; orderId?: string }[] = [];
  const collected: Record<string, number> = { tunde: 0, ngozi: 0, ibrahim: 0 };
  const recent = days.slice(-2);

  for (const day of days) {
    const w = dow(day);
    if (w === 0) continue;
    const isToday = day === TODAY;
    log(day);
    for (const [rk, cfg] of Object.entries(reps)) {
      const mine = customers.filter((c) => c.by === rk);
      const n = Math.min(mine.length, int(cfg.visits[0], cfg.visits[1]) - (w === 6 ? 1 : 0) - (isToday ? 2 : 0));
      const todays = [...mine].sort(() => rnd() - 0.5).slice(0, Math.max(n, 1));
      let h = 9, m = int(0, 30);
      for (const [i, c] of todays.entries()) {
        const inAt = isToday ? null : ts(day, h, m);
        const v = await tryRpc(S[rk], "check_in_visit", { p_customer_id: c.id, p_lat: c.lat + (rnd() - 0.5) * 0.0008, p_lng: c.lng + (rnd() - 0.5) * 0.0008, p_accuracy: int(8, 35), p_client_time: inAt, p_idempotency_key: uuid() });
        if (!v) continue;
        m += int(15, 45); while (m >= 60) { m -= 60; h++; }
        const outAt = isToday ? null : ts(day, h, m);
        const order = rnd() < (c.channel === "modern_trade" ? 0.5 : cfg.conv);
        const outcome = order ? "order_taken" : rnd() < 0.5 ? "follow_up" : "no_order";
        if (isToday && i === todays.length - 1 && rk !== "ibrahim") continue; // still at the customer
        await tryRpc(S[rk], "check_out_visit", { p_visit_id: v.id, p_lat: c.lat, p_lng: c.lng, p_outcome: outcome,
          p_note: outcome === "follow_up" ? pick(["Call back Friday", "Owner travelling, return next week", "Wants Pants XL when in stock"]) : null, p_client_time: outAt, p_idempotency_key: uuid() });
        if (inAt) backdate.push({ table: "visit", id: v.id, at: inAt });
        m += int(20, 50); while (m >= 60) { m -= 60; h++; }
        if (!order) continue;
        const pool = products.filter(repStock);
        const lines = [...pool].sort(() => rnd() - 0.5).slice(0, int(2, c.channel === "modern_trade" ? 6 : 4));
        const items = lines.map((p) => {
          const base = p.kind === "wipes" ? int(6, 24) : p.kind === "mini" ? int(5, 20) : int(2, 8);
          return { product_id: p.id, quantity: Math.max(1, Math.round(base * cfg.size * (c.channel === "modern_trade" ? 4 : 1))), is_promo: false, discount_type: null, discount_value: null };
        });
        const o = await tryRpc(S[rk], "place_customer_order", { p_customer_id: c.id, p_items: items, p_note: null, p_idempotency_key: uuid() });
        if (!o) continue;
        const value = items.reduce((s, it) => s + it.quantity * products.find((p) => p.id === it.product_id)!.price, 0);
        const waiting = isToday && rnd() < 0.6;
        if (!waiting) {
          await rpc(S.store, "fulfil_customer_order", { p_order_id: o.id });
          if (!recent.includes(day) || rnd() < 0.3) await tryRpc(S[rk], "acknowledge_customer_order", { p_order_id: o.id });
        }
        if (!isToday) backdate.push({ table: "order", id: o.id, at: ts(day, h, m), date: day });
        if (!waiting) {
          const r = rnd();
          const share = r < 0.65 ? 1 : r < 0.85 ? 0.5 : 0;
          if (share > 0) {
            const due = days[Math.min(days.length - 1, days.indexOf(day) + int(0, 6))];
            pendingPay.push({ due, by: rk, customer: c, amount: Math.round(value * share / 100) * 100, method: c.channel === "modern_trade" || rnd() < 0.25 ? "transfer" : "cash", orderId: o.id });
          }
        }
      }
    }

    if (w === 2 || w === 4 || isToday) {
      const mt = customers.filter((c) => c.by === "store");
      for (const c of [...mt].sort(() => rnd() - 0.5).slice(0, int(1, 2))) {
        const pool = products.filter((p) => p.kind === "carton" || p.kind === "wipes" || p.category === "Pants");
        const items = [...pool].sort(() => rnd() - 0.5).slice(0, int(3, 6)).map((p) => ({ product_id: p.id, quantity: p.kind === "wipes" ? int(40, 120) : int(10, 30) }));
        const rows = await tryRpc<any[]>(S.store, "record_warehouse_sale", { p_sale_date: day, p_customer_id: c.id, p_walk_in_name: null, p_walk_in_phone: null, p_items: items, p_idempotency_key: uuid() });
        if (!rows) continue;
        const value = rows.reduce((s, r) => s + Number(r.line_total ?? r.quantity * r.unit_price), 0);
        if (!isToday) { const at = ts(day, int(10, 15), int(0, 59)); for (const r of rows) backdate.push({ table: "sale", id: r.id, at }); }
        if (rnd() < 0.8) {
          const due = days[Math.min(days.length - 1, days.indexOf(day) + int(5, 14))];
          pendingPay.push({ due, by: "store", customer: c, amount: Math.round(value * (rnd() < 0.6 ? 1 : 0.6) / 1000) * 1000, method: "transfer" });
        }
      }
    }

    for (const p of pendingPay.filter((x) => x.due === day)) {
      const ref = p.method === "transfer" ? `TRF${int(100000, 999999)}` : null;
      const at = ts(day, int(11, 17), int(0, 59));
      if (p.by === "store") {
        const row = await tryRpc(S.store, "record_warehouse_payment", { p_customer_id: p.customer.id, p_amount: p.amount, p_method: p.method, p_reference: ref, p_payment_date: day, p_note: null, p_idempotency_key: uuid() });
        if (!row) continue;
        if (!isToday) backdate.push({ table: "cpay", id: row.id, at });
        if (!recent.includes(day)) {
          await tryRpc(S.manager, "acknowledge_customer_payment", { p_payment_id: row.id, p_transfer_reference: ref, p_proof_name: null });
          await tryRpc(owner, "confirm_customer_payment", { p_payment_id: row.id });
        }
      } else {
        const row = await tryRpc(S[p.by], "record_customer_payment", { p_customer_id: p.customer.id, p_amount: p.amount, p_method: p.method, p_reference: ref, p_payment_date: day, p_order_id: p.orderId ?? null, p_note: null, p_idempotency_key: uuid() });
        if (!row) continue;
        collected[p.by] += p.amount;
        if (!isToday) backdate.push({ table: "cpay", id: row.id, at });
      }
    }

    if (w === 6) {
      for (const rk of Object.keys(reps)) {
        const amt = Math.floor(collected[rk] * (rk === "ibrahim" ? 0.7 : 0.92) / 1000) * 1000;
        if (amt <= 0) continue;
        const transfer = Math.floor(amt * 0.4 / 1000) * 1000;
        const pay = await tryRpc(S[rk], "submit_payment", { p_payment_date: day, p_cash_amount: amt - transfer, p_transfer_amount: transfer, p_transfer_reference: transfer ? `PAYIN${int(10000, 99999)}` : null, p_note: null, p_idempotency_key: uuid() });
        if (!pay) continue;
        collected[rk] -= amt;
        backdate.push({ table: "pay", id: pay.id, at: ts(day, 17, int(0, 50)) });
        if (days.indexOf(day) < days.length - 4) {
          await tryRpc(S.manager, "acknowledge_payment", { p_payment_id: pay.id, p_transfer_reference: pay.transfer_reference, p_proof_name: null });
          await tryRpc(owner, "confirm_payment", { p_payment_id: pay.id });
        }
      }
    }

    if (w === 1) {
      const top = products.filter((p) => p.kind === "jumbo" && p.sku !== "GPN-XL-JMB").sort(() => rnd() - 0.5).slice(0, 3);
      for (const p of top) {
        const a = await tryRpc(S.store, "add_stock", { p_branch_id: branch!.id, p_product_id: p.id, p_quantity: int(2, 4) * 100, p_note: "Delivery from the Ikeja factory",
          p_batch_number: null, p_expiry_date: "2028-09-30", p_emergency: false, p_emergency_reason: null, p_idempotency_key: uuid() });
        if (!a) continue;
        backdate.push({ table: "approval", id: a.id, at: ts(day, 8, int(0, 50)) });
        if (days.indexOf(day) < days.length - 3) await tryRpc(S.manager, "approve_requests", { p_request_ids: [a.id] });
      }
    }
  }

  const nbMini = products.find((p) => p.sku === "GCD-NB-MINI")!;
  await tryRpc(S.store, "request_product_deactivation", { p_product_id: nbMini.id, p_reason: "Slow seller, supplier changing the pack" });

  // Targets: Tunde comfortably over, Ngozi about on, Ibrahim under
  const { data: sold } = await admin.from("sales").select("sales_rep_id, line_total, quantity, unit_price, status").eq("tenant_id", TENANT).neq("status", "voided");
  const total: Record<string, number> = {};
  for (const r of sold ?? []) total[r.sales_rep_id] = (total[r.sales_rep_id] ?? 0) + Number(r.line_total ?? r.quantity * r.unit_price);
  const factor = { tunde: 0.55, ngozi: 0.72, ibrahim: 1.1 } as const;
  for (const rk of Object.keys(factor) as (keyof typeof factor)[]) {
    const monthly = Math.round(((total[ids[rk]] ?? 0) * factor[rk]) / 100000) * 100000;
    for (const month of ["2026-10", "2026-11", "2026-12"])
      await tryRpc(owner, "create_target", { p_rep_id: ids[rk], p_month: month, p_amount: month === "2026-10" ? Math.round(monthly * 0.3 / 100000) * 100000 : monthly });
  }

  writeFileSync("scripts/demo-seed/backdate.json", JSON.stringify({ ids, branch: branch!.id, backdate }, null, 1));
  log("done", backdate.length, "rows to backdate");
}
main().catch((e) => { console.error(e); process.exit(1); });
