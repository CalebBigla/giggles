import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
const s = JSON.parse(readFileSync("/root/.cache/lovable-auth/session.json", "utf8"));
const owner = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${s.access_token}` } } });
const { data: t } = await owner.from("targets").select("id, month, user_id, users:user_id(first_name)");
const want: Record<string, number> = { Tunde: 18000000, Ngozi: 11000000, Ibrahim: 17000000 };
for (const r of t as any[]) {
  const m = want[r.users.first_name]!;
  const amt = r.month === "2026-10" ? Math.round(m * 0.35 / 100000) * 100000 : m;
  const { error } = await owner.rpc("update_target_amount", { p_target_id: r.id, p_amount: amt });
  console.log(r.users.first_name, r.month, amt, error?.message ?? "ok");
}
