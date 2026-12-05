// Test-only fixtures use the real invite/signup path; production account roles are never changed.
module.exports = async function demoSwitch(db, { ID }) {
  let passed = 0;
  const failures = [];
  const check = (name, condition, detail = "") => condition ? passed++ : failures.push(`${name} ${detail}`);
  async function as(role, userId, sql, params = []) {
    try {
      return await db.transaction(async (tx) => {
        await tx.exec(`SET LOCAL ROLE ${role}`);
        await tx.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
        return { rows: (await tx.query(sql, params)).rows };
      });
    } catch (error) { return { error }; }
  }
  const invite = await as("authenticated", ID.owner,
    "SELECT public.create_team_invite('Damaris','Store','damaris.store@giggles.demo',null,'storekeeper',null) r");
  const row = invite.rows?.[0]?.r;
  check("normal invite path available", !!row, invite.error?.message);
  if (!row) throw new Error("Demo switch test fixture failed");
  const signup = await db.query("INSERT INTO auth.users(email,raw_user_meta_data) VALUES($1,$2) RETURNING id", [row.email, JSON.stringify({ team_invite_id: row.id, team_invite_token_hash: row.tokenHash })]);
  const demoId = signup.rows[0].id;
  const reserve = "SELECT public.reserve_demo_account_switch($1,$2,$3,$4) id";
  const args = (key, caller = ID.owner, target = demoId) => [ID.owner, caller, target, key];
  const key = (n) => `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`;

  for (const user of [ID.owner, ID.mgrA1, demoId]) {
    const forbidden = await as("authenticated", user, reserve, args(key(1)));
    check(`ordinary user ${user} cannot reserve`, forbidden.error?.code === "42501");
  }
  const hidden = await as("authenticated", ID.owner, "SELECT * FROM public.demo_account_switches");
  check("switch records are not exposed to ordinary users", hidden.error?.code === "42501");
  const foreign = await as("service_role", ID.owner, reserve, args(key(2), ID.owner, ID.repB1));
  check("cross-tenant targets are forbidden", foreign.error?.code === "42501");
  const unlisted = await as("service_role", ID.owner, reserve, args(key(2), ID.owner, ID.repA1));
  check("non-demo targets are forbidden", unlisted.error?.code === "42501");
  const badCaller = await as("service_role", ID.owner, reserve, args(key(2), ID.mgrA1));
  check("non-owner non-demo caller refused", badCaller.error?.code === "42501");

  for (let i = 1; i <= 10; i++) {
    const result = await as("service_role", ID.owner, reserve, args(key(i), i === 2 ? demoId : ID.owner));
    check(`rolling limit accepts switch ${i} of 10`, !result.error, result.error?.message);
  }
  const blocked = await as("service_role", ID.owner, reserve, args(key(11)));
  check("11th switch in a minute is refused", blocked.error?.message.includes("Switch limit reached"));
  const replay = await as("service_role", ID.owner, reserve, args(key(1)));
  check("idempotent reservation retry does not consume another slot", !replay.error);
  const mismatch = await as("service_role", ID.owner, reserve, args(key(1), ID.owner, ID.owner));
  check("idempotency key cannot be reused for a different target", mismatch.error?.code === "42501");
  const deniedComplete = await as("authenticated", demoId, "SELECT public.complete_demo_account_switch($1)", [key(1)]);
  check("ordinary users cannot complete/audit switches", deniedComplete.error?.code === "42501");
  const complete = await as("service_role", ID.owner, "SELECT public.complete_demo_account_switch($1)", [key(1)]);
  check("server completes the switch", !complete.error, complete.error?.message);
  const repeat = await as("service_role", ID.owner, "SELECT public.complete_demo_account_switch($1)", [key(1)]);
  check("completion retry is idempotent", !repeat.error);
  const audit = (await db.query("SELECT actor_id, entity_id, metadata FROM public.activities WHERE action='demo_account_switch' AND metadata->>'switch_id'=$1", [key(1)])).rows;
  check("one completed switch has exactly one audit entry", audit.length === 1);
  check("audit identifies original owner, caller and real target", audit[0]?.actor_id === ID.owner && audit[0]?.entity_id === demoId && audit[0]?.metadata.caller_id === ID.owner);
  await db.query("UPDATE public.demo_account_switches SET created_at=clock_timestamp()-interval '61 seconds'");
  const reset = await as("service_role", ID.owner, reserve, args(key(11)));
  check("rolling limit reopens after 60 seconds", !reset.error, reset.error?.message);
  console.log(`\nDemo switch database tests: ${passed} passed, ${failures.length} failed`);
  failures.forEach((failure) => console.log("  FAIL " + failure));
  module.exports.result = { passed, failed: failures.length };
};