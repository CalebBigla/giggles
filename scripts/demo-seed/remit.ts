/** Second pass: a pending pay-in per rep and the manager → Owner remittances (Oct confirmed, Nov awaiting the Owner). */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
const URL = process.env.SUPABASE_URL!, ANON = process.env.SUPABASE_PUBLISHABLE_KEY!;
const sign = async (email: string) => { const c = createClient(URL, ANON, { auth: { persistSession: false } }); const r = await c.auth.signInWithPassword({ email, password: process.env.DEMO_PASSWORD! }); if (r.error) throw r.error; return c; };
const s = JSON.parse(readFileSync(process.env.OWNER_SESSION_FILE!, "utf8"));
const owner = createClient(URL, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${s.access_token}` } } });
const call = async (c: any, n: string, a: object) => { const { data, error } = await c.rpc(n, a); if (error) console.log("skip", n, error.message); return data; };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
for (const [email, cash] of [["tunde.rep@giggles.demo", 180000], ["ngozi.rep@giggles.demo", 95000]] as const) {
  const c = await sign(email);
  const p = await call(c, "submit_payment", { p_payment_date: today, p_cash_amount: cash, p_transfer_amount: 0, p_transfer_reference: null, p_note: null, p_idempotency_key: crypto.randomUUID() });
  console.log("pay-in", p?.id);
}
const mgr = await sign("akin.manager@giggles.demo");
for (const period of ["2026-10", "2026-11"]) {
  // Ask the server what is due by submitting with zero, reading the error is not possible; compute from pay-ins instead.
  const { data: pays } = await mgr.from("payments").select("cash_amount,transfer_amount,status,period").eq("period", period).in("status", ["acknowledged", "confirmed"]);
  const due = (pays ?? []).reduce((t: number, p: any) => t + Number(p.cash_amount) + Number(p.transfer_amount), 0);
  const transfer = Math.floor(due * 0.7 / 1000) * 1000, cash = Math.floor(due * 0.25 / 1000) * 1000;
  const r = await call(mgr, "submit_manager_remittance", { p_period: period, p_cash_amount: cash, p_transfer_amount: transfer, p_transfer_reference: `REM-${period}`, p_note: null });
  console.log(period, due, r?.id);
  if (r && period === "2026-10") await call(owner, "confirm_manager_remittance", { p_remittance_id: r.id });
}
