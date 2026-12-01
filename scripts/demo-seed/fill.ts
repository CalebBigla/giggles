/**
 * Third pass: the first pass ran some sizes out of stock in mid-November, so ~100
 * "order taken" visits got no order. Restock (Owner, applied at once), then raise the
 * missing orders through the normal order → fulfil → acknowledge → payment path.
 * Writes fill.json: [processing time, visit check-out] pairs for backdating.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
const URL = process.env.SUPABASE_URL!, ANON = process.env.SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const sign = async (email: string) => { const c = createClient(URL, ANON, { auth: { persistSession: false } }); const r = await c.auth.signInWithPassword({ email, password: process.env.DEMO_PASSWORD! }); if (r.error) throw r.error; return c; };
const s = JSON.parse(readFileSync(process.env.OWNER_SESSION_FILE!, "utf8"));
const owner = createClient(URL, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${s.access_token}` } } });
const call = async (c: any, n: string, a: object) => { const { data, error } = await c.rpc(n, a); if (error) { console.log("skip", n, error.message); return null; } return data; };
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const lagos = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date(iso));
const KEEP_LOW = new Set(["GCD-NB-MINI", "GWP-120", "GCD-NB-CTN", "GPN-XL-JMB", "GCD-XL-MINI", "GCD-L-MINI"]);

const { data: branch } = await admin.from("branches").select("id").single();
const { data: products } = await admin.from("products").select("id, sku, unit_price");
const restock: string[] = [];
for (const p of products!) {
  if (KEEP_LOW.has(p.sku) || p.sku.endsWith("-CTN")) continue;
  const a = await call(owner, "add_stock", { p_branch_id: branch!.id, p_product_id: p.id, p_quantity: p.sku.includes("MINI") ? 500 : 800, p_note: "Mid-month delivery",
    p_batch_number: null, p_expiry_date: "2028-11-30", p_emergency: false, p_emergency_reason: null, p_idempotency_key: crypto.randomUUID() });
  if (a) restock.push(a.id);
}
const { data: users } = await admin.from("users").select("id, email, role");
const C: Record<string, any> = {};
for (const u of users!) if (u.role === "sales_rep" || u.role === "storekeeper") C[u.id] = await sign(u.email);
const store = users!.find((u) => u.role === "storekeeper")!.id;
const { data: visits } = await admin.from("customer_visits").select("id, rep_id, customer_id, check_in_at, check_out_at").eq("outcome", "order_taken").order("check_in_at");
const { data: orders } = await admin.from("customer_orders").select("rep_id, customer_id, created_at");
const { data: custs } = await admin.from("customers").select("id, channel");
const repSize: Record<string, number> = {};
for (const u of users!) repSize[u.id] = u.email.startsWith("tunde") ? 1.25 : u.email.startsWith("ngozi") ? 1.0 : 0.85;
const pool = products!.filter((p) => !p.sku.endsWith("-CTN") && !KEEP_LOW.has(p.sku));
const map: [string, string][] = [];
for (const v of visits!) {
  const day = lagos(v.check_in_at);
  if (orders!.some((o) => o.rep_id === v.rep_id && o.customer_id === v.customer_id && lagos(o.created_at) === day)) continue;
  const mt = custs!.find((c) => c.id === v.customer_id)?.channel === "modern_trade";
  const items = [...pool].sort(() => rnd() - 0.5).slice(0, int(2, mt ? 6 : 4)).map((p) => {
    const base = p.sku.startsWith("GWP") ? int(6, 24) : p.sku.includes("MINI") ? int(5, 20) : int(2, 8);
    return { product_id: p.id, quantity: Math.max(1, Math.round(base * repSize[v.rep_id]! * (mt ? 4 : 1))), is_promo: false, discount_type: null, discount_value: null };
  });
  map.push([new Date().toISOString(), v.check_out_at ?? v.check_in_at]);
  const o = await call(C[v.rep_id], "place_customer_order", { p_customer_id: v.customer_id, p_items: items, p_note: null, p_idempotency_key: crypto.randomUUID() });
  if (!o) continue;
  await call(C[store], "fulfil_customer_order", { p_order_id: o.id });
  if (day < "2026-12-01") await call(C[v.rep_id], "acknowledge_customer_order", { p_order_id: o.id });
  const value = items.reduce((t, it) => t + it.quantity * Number(products!.find((p) => p.id === it.product_id)!.unit_price), 0);
  if (rnd() < 0.8) {
    const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + int(0, 5));
    const pd = d.toISOString().slice(0, 10) > today ? today : d.toISOString().slice(0, 10);
    await call(C[v.rep_id], "record_customer_payment", { p_customer_id: v.customer_id, p_amount: Math.round(value * (rnd() < 0.75 ? 1 : 0.5) / 100) * 100,
      p_method: mt || rnd() < 0.25 ? "transfer" : "cash", p_reference: `TRF${int(100000, 999999)}`, p_payment_date: pd, p_order_id: o.id, p_note: null, p_idempotency_key: crypto.randomUUID() });
  }
}
writeFileSync("scripts/demo-seed/fill.json", JSON.stringify({ restock, map }));
console.log("filled", map.length, "start", map[0]?.[0], "end", new Date().toISOString());
