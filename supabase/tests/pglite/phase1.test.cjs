// Phase 1 checks: the Owner can correct the business name through Settings
// (update_tenant_settings), and nobody else can; and the Owner confirms staff that a
// manager invites and onboards (migration 0061).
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

  // ---- Owner confirms staff (migration 0061) ----
  // A manager invites and onboards; the account stays locked until the Owner confirms.
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const trig = (await one(`SELECT tgenabled FROM pg_trigger WHERE tgname = 'on_auth_user_created'`)).tgenabled;
  await db.exec(`ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created`);
  const signUp = async (invite) =>
    (
      await db.query(`INSERT INTO auth.users (email, raw_user_meta_data) VALUES ($1, $2) RETURNING id`, [
        invite.email,
        JSON.stringify({ team_invite_id: invite.id, team_invite_token_hash: invite.tokenHash }),
      ])
    ).rows[0].id;
  const statusOf = async (id) => one(`SELECT status, role, joined_at FROM public.users WHERE id = $1`, [id]);
  const requestFor = async (userId) =>
    one(`SELECT * FROM public.approval_requests WHERE type = 'team_member' AND member_data ->> 'userId' = $1`, [userId]);
  const notes = async (recipient, requestId, type) =>
    Number(
      (
        await one(
          `SELECT count(*) n FROM public.notifications WHERE recipient_id = $1 AND entity_id = $2 AND type = $3`,
          [recipient, requestId, type],
        )
      ).n,
    );
  const usersBefore = await db.query(`SELECT id, status FROM public.users ORDER BY id`);

  // 1. Manager invites a rep; the person signs up; the account is locked.
  const inv = await as(
    ID.mgrA1,
    `SELECT public.create_team_invite('Tolu','Rep','tolu@a.test','0803','sales_rep',null) r`,
  );
  check("staff: a manager can invite a rep", !inv.error, inv.error?.message);
  const tolu = await signUp(inv.rows[0].r);
  const t1 = await statusOf(tolu);
  check("staff: manager's invitee signs up locked (pending)", t1.status === "pending" && t1.role === "sales_rep", JSON.stringify(t1));
  const req = await requestFor(tolu);
  check("staff: an approval request waits for the Owner", req?.status === "pending" && req.requested_by === ID.mgrA1);
  check("staff: the Owner is notified", (await notes(ID.owner, req.id, "approval_requested")) === 1);
  const locked = await as(tolu, `SELECT public.update_preferences('DD/MM/YYYY','week')`);
  check("staff: a locked account can do nothing", locked.error?.code === "42501", locked.error?.message);

  // 2. Nobody but the Owner confirms, and only in Approvals.
  const mgrApprove = await as(ID.mgrA1, `SELECT * FROM public.approve_requests(ARRAY[$1]::uuid[])`, [req.id]);
  check("staff: a manager cannot confirm", !!mgrApprove.error);
  const mgrOn = await as(ID.mgrA1, `SELECT public.set_team_member_status($1,'active')`, [tolu]);
  check("staff: a manager cannot switch the account on", !!mgrOn.error);
  const ownerOn = await as(ID.owner, `SELECT public.set_team_member_status($1,'active')`, [tolu]);
  check("staff: the team page sends the Owner to Approvals", /Approvals/.test(ownerOn.error?.message ?? ""), ownerOn.error?.message);
  const ownerEdit = await as(
    ID.owner,
    `SELECT public.update_team_member($1,'Tolu','Rep','sales_rep',$2,'active')`,
    [tolu, ID.brA1],
  );
  check("staff: editing cannot switch a waiting account on", !!ownerEdit.error);
  check("staff: still locked after those attempts", (await statusOf(tolu)).status === "pending");

  // 3. The Owner confirms: the account is active, the manager is told.
  const okApprove = await as(ID.owner, `SELECT * FROM public.approve_requests(ARRAY[$1]::uuid[])`, [req.id]);
  check("staff: the Owner confirms", !okApprove.error, okApprove.error?.message);
  const t2 = await statusOf(tolu);
  check("staff: confirmed account is active, joined on the day confirmed", t2.status === "active" && new Date(t2.joined_at) >= new Date(t1.joined_at));
  check("staff: the inviting manager is notified", (await notes(ID.mgrA1, req.id, "approval_approved")) === 1);
  const works = await as(tolu, `SELECT public.update_preferences('DD/MM/YYYY','week')`);
  check("staff: the confirmed account can work", !works.error, works.error?.message);
  const again = await as(ID.owner, `SELECT * FROM public.approve_requests(ARRAY[$1]::uuid[])`, [req.id]);
  check("staff: confirming twice is refused", !!again.error);
  const invites = await one(`SELECT count(*) n FROM public.team_invites WHERE email = 'tolu@a.test'`);
  check("staff: exactly one invite for the person", Number(invites.n) === 1);

  // 4. The Owner declines another sign-up: it stays locked.
  const inv2 = await as(
    ID.mgrA1,
    `SELECT public.create_team_invite('Bisi','Store','bisi@a.test',null,'storekeeper',null) r`,
  );
  const bisi = await signUp(inv2.rows[0].r);
  const req2 = await requestFor(bisi);
  const noReason = await as(ID.owner, `SELECT * FROM public.reject_request($1,'')`, [req2.id]);
  check("staff: declining needs a reason", !!noReason.error);
  const decl = await as(ID.owner, `SELECT * FROM public.reject_request($1,'Not hiring for this role')`, [req2.id]);
  check("staff: the Owner declines", !decl.error, decl.error?.message);
  check("staff: declined account stays locked (rejected)", (await statusOf(bisi)).status === "rejected");
  check("staff: the manager is told why", (await notes(ID.mgrA1, req2.id, "approval_rejected")) === 1);
  const declOn = await as(ID.mgrA1, `SELECT public.set_team_member_status($1,'active')`, [bisi]);
  check("staff: a manager cannot switch a declined account on", declOn.error?.code === "42501");

  // 5. The Owner's own invite is active at once, with no approval step.
  const inv3 = await as(
    ID.owner,
    `SELECT public.create_team_invite('Ife','Rep','ife@a.test',null,'sales_rep',null) r`,
  );
  const ife = await signUp(inv3.rows[0].r);
  check("staff: Owner's invitee is active at once", (await statusOf(ife)).status === "active");
  check("staff: no approval request for an Owner invite", !(await requestFor(ife)));

  // 6. Who invites and who switches accounts off.
  const repInv = await as(ID.repA1, `SELECT public.create_team_invite('X','Y','x@a.test',null,'sales_rep',null)`);
  check("staff: a rep cannot invite", repInv.error?.code === "42501");
  const skInv = await as(ID.skA1, `SELECT public.create_team_invite('X','Y','x2@a.test',null,'sales_rep',null)`);
  check("staff: a storekeeper cannot invite", skInv.error?.code === "42501");
  const off = await as(ID.mgrA1, `SELECT public.set_team_member_status($1,'inactive')`, [tolu]);
  check("staff: a manager can switch an account off", !off.error, off.error?.message);
  const backOn = await as(ID.mgrA1, `SELECT public.set_team_member_status($1,'active')`, [tolu]);
  check("staff: but cannot switch it back on", backOn.error?.code === "42501");
  const ownerBack = await as(ID.owner, `SELECT public.set_team_member_status($1,'active')`, [tolu]);
  check("staff: the Owner can switch it back on", !ownerBack.error, ownerBack.error?.message);

  // 7. Accounts that existed before were not touched.
  const after = await db.query(`SELECT id, status FROM public.users WHERE id = ANY($1::uuid[]) ORDER BY id`, [
    usersBefore.rows.map((r) => r.id),
  ]);
  check("staff: existing accounts unchanged", JSON.stringify(after.rows) === JSON.stringify(usersBefore.rows));

  if (trig === "D") await db.exec(`ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created`);

  console.log(`\nPhase 1 tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  FAIL " + f);
  module.exports.result = { passed, failed: failures.length };
};
