// Phase 1 checks: the Owner can correct the business name through Settings
// (update_tenant_settings), and nobody else can.
module.exports = async function phase1(db, { ID }) {
  let passed = 0;
  const failures = [];
  const check = (name, cond, detail = "") => {
    if (cond) passed++;
    else failures.push(`${name}${detail ? " — " + detail : ""}`);
  };
  async function as(userId, sql, params = []) {
    try {
      return await db.transaction(async (tx) => {
        await tx.exec(`SET LOCAL ROLE authenticated`);
        await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
        return { rows: (await tx.query(sql, params)).rows };
      });
    } catch (e) {
      return { error: { message: e.message, code: e.code } };
    }
  }
  const nameOf = async () =>
    (
      await db.query(
        `SELECT t.name FROM public.tenants t JOIN public.users u ON u.tenant_id = t.id WHERE u.id = $1`,
        [ID.owner],
      )
    ).rows[0].name;

  const before = await nameOf();
  const r = await as(
    ID.owner,
    `SELECT * FROM public.update_tenant_settings('giggle',null,null,null,null,null)`,
  );
  check("owner can set the business name", !r.error, r.error?.message);
  const fixed = await as(
    ID.owner,
    `SELECT * FROM public.update_tenant_settings('Giggles',null,null,null,null,null)`,
  );
  check("owner corrects 'giggle' to 'Giggles'", !fixed.error, fixed.error?.message);
  check("business name is now 'Giggles'", (await nameOf()) === "Giggles", `got ${await nameOf()}`);
  const mgr = await as(
    ID.mgrA1,
    `SELECT * FROM public.update_tenant_settings('Hacked',null,null,null,null,null)`,
  );
  check("a manager cannot change the business name", !!mgr.error);
  check("name unchanged after the manager's attempt", (await nameOf()) === "Giggles");
  // Put the original name back so later suites see what they expect.
  await as(ID.owner, `SELECT * FROM public.update_tenant_settings($1,null,null,null,null,null)`, [
    before,
  ]);

  console.log(`\nPhase 1 tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  FAIL " + f);
  module.exports.result = { passed, failed: failures.length };
};
