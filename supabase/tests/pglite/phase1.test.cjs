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

  // ---- The invite email opens the onboarding form (migration 0062) ----
  // Everyone invited (by the Owner or a manager) fills in the form; the account stays
  // locked with no role until the Owner approves the submitted form.
  async function call(role, userId, sql, params = []) {
    try {
      return await db.transaction(async (tx) => {
        await tx.exec(`SET LOCAL ROLE ${role}`);
        if (userId) await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
        return { rows: (await tx.query(sql, params)).rows };
      });
    } catch (e) {
      return { error: { message: e.message, code: e.code } };
    }
  }
  const hashOf = async (raw) => (await one(`SELECT public.hash_token($1) h`, [raw])).h;
  const GUARANTOR = `'{"yearsKnown":"5","relationship":"Uncle","character":"Honest","signature":"G. Uncle","signedDate":"2026-12-01"}'::jsonb`;
  const formFor = (first, last, email) =>
    JSON.stringify({ firstName: first, lastName: last, email, phone: "0809 111 2222" });
  const onbOf = async (id) => one(`SELECT * FROM public.onboardings WHERE id = $1`, [id]);
  const inviteWithForm = async (actor, first, email, role, raw) =>
    as(actor, `SELECT public.create_team_invite($1,'Form',$2,'0803',$3,null,$4) r`, [
      first,
      email,
      role,
      await hashOf(raw),
    ]);

  // 8. A manager invites a rep: the invite carries a prefilled form.
  const rawA = "form-link-raw-manager-0001";
  const fInv = await inviteWithForm(ID.mgrA1, "Kemi", "kemi@form.test", "sales_rep", rawA);
  check("form: a manager's invite creates the form", !fInv.error && !!fInv.rows[0].r.onboardingId, fInv.error?.message);
  if (fInv.error) throw new Error("form invite: " + fInv.error.message);
  const fOnb = await onbOf(fInv.rows[0].r.onboardingId);
  check(
    "form: prefilled from the invite and linked to it",
    fOnb.status === "invited" && fOnb.team_invite_id === fInv.rows[0].r.id && fOnb.data.email === "kemi@form.test"
      && fOnb.data.firstName === "Kemi" && fOnb.assigned_role === "sales_rep" && fOnb.user_id === null,
    JSON.stringify({ s: fOnb.status, d: fOnb.data, r: fOnb.assigned_role }),
  );
  const kemi = await signUp(fInv.rows[0].r);
  const k1 = await statusOf(kemi);
  check("form: the invitee's account is locked with no role", k1.status === "pending" && k1.role === null, JSON.stringify(k1));
  check("form: no Approvals request (the Owner approves the form)", !(await requestFor(kemi)));
  const byToken = await call("anon", null, `SELECT * FROM public.get_onboarding_by_token($1)`, [rawA]);
  check("form: the emailed link opens the form", byToken.rows?.length === 1 && byToken.rows[0].from_invite === true, byToken.error?.message);
  check("form: an unknown link opens nothing", (await call("anon", null, `SELECT * FROM public.get_onboarding_by_token('nope')`)).rows?.length === 0);

  // Only the server may look up the account to set the password.
  const anonAcct = await call("anon", null, `SELECT public.invite_onboarding_account($1) u`, [rawA]);
  check("form: a visitor cannot look up the account", !!anonAcct.error);
  const mgrAcct = await as(ID.mgrA1, `SELECT public.invite_onboarding_account($1) u`, [rawA]);
  check("form: a signed-in user cannot look up the account", !!mgrAcct.error);
  const svcAcct = await call("service_role", null, `SELECT public.invite_onboarding_account($1) u`, [rawA]);
  check("form: the server finds the invitee's account", svcAcct.rows?.[0]?.u === kemi, svcAcct.error?.message);
  const svcBad = await call("service_role", null, `SELECT public.invite_onboarding_account('nope') u`);
  check("form: a wrong link finds no account", !!svcBad.error);

  // Nobody switches the account on while the form is open.
  const fOwnerOn = await as(ID.owner, `SELECT public.set_team_member_status($1,'active')`, [kemi]);
  check("form: the Owner cannot switch it on from the team page", /still onboarding/.test(fOwnerOn.error?.message ?? ""), fOwnerOn.error?.message);
  const fMgrOff = await as(ID.mgrA1, `SELECT public.set_team_member_status($1,'inactive')`, [kemi]);
  check("form: a manager cannot switch it off either", !!fMgrOff.error);
  const fLocked = await as(kemi, `SELECT public.update_preferences('DD/MM/YYYY','week')`);
  check("form: the locked account can do nothing", fLocked.error?.code === "42501", fLocked.error?.message);

  // Submitting: guarantor first, then only with the invited email.
  const g = await call("anon", null, `SELECT * FROM public.submit_guarantor_on_behalf($1, ${GUARANTOR})`, [rawA]);
  check("form: the invitee completes the guarantor form", !g.error, g.error?.message);
  const wrongMail = await call("anon", null, `SELECT * FROM public.submit_onboarding($1,$2::jsonb,$3)`, [
    rawA,
    formFor("Kemi", "Adeyemi", "other@form.test"),
    "other@form.test",
  ]);
  check("form: submitting with another email is refused", /invite was sent to/.test(wrongMail.error?.message ?? ""), wrongMail.error?.message);
  const sub = await call("anon", null, `SELECT * FROM public.submit_onboarding($1,$2::jsonb,$3)`, [
    rawA,
    formFor("Kemi", "Adeyemi", "kemi@form.test"),
    "Kemi@form.test",
  ]);
  check("form: the invitee submits the form", !sub.error, sub.error?.message);
  const fOnb2 = await onbOf(fOnb.id);
  check("form: submitting links the form to the account", fOnb2.status === "submitted" && fOnb2.user_id === kemi && !!fOnb2.used_at);
  const named = await one(`SELECT first_name, last_name, phone, status FROM public.users WHERE id = $1`, [kemi]);
  check(
    "form: the account takes the name from the form, still locked",
    named.last_name === "Adeyemi" && named.phone === "0809 111 2222" && named.status === "pending",
    JSON.stringify(named),
  );
  check("form: the link closes after submitting", (await call("anon", null, `SELECT * FROM public.get_onboarding_by_token($1)`, [rawA])).rows?.length === 0);
  const lateAcct = await call("service_role", null, `SELECT public.invite_onboarding_account($1) u`, [rawA]);
  check("form: no password can be set after submitting", !!lateAcct.error);
  check("form: the Owner is notified", (await notes(ID.owner, fOnb.id, "onboarding_submitted")) === 1);

  // Only the Owner approves; approving gives the role and switches the account on.
  const mgrG = await as(ID.mgrA1, `SELECT * FROM public.review_guarantor($1,'accepted',null)`, [fOnb.id]);
  check("form: a manager cannot accept the guarantor", !!mgrG.error);
  const mgrAp = await as(ID.mgrA1, `SELECT * FROM public.approve_onboarding($1,'sales_rep',$2)`, [fOnb.id, ID.brA1]);
  check("form: a manager cannot approve the form", !!mgrAp.error);
  check("form: still locked after the manager's attempts", (await statusOf(kemi)).status === "pending");
  const okG = await as(ID.owner, `SELECT * FROM public.review_guarantor($1,'accepted',null)`, [fOnb.id]);
  check("form: the Owner accepts the guarantor", !okG.error, okG.error?.message);
  const okAp = await as(ID.owner, `SELECT * FROM public.approve_onboarding($1,'sales_rep',$2)`, [fOnb.id, ID.brA1]);
  check("form: the Owner approves the form", !okAp.error, okAp.error?.message);
  const k2 = await statusOf(kemi);
  check("form: approved account is active with its role", k2.status === "active" && k2.role === "sales_rep", JSON.stringify(k2));
  const kWorks = await as(kemi, `SELECT public.update_preferences('DD/MM/YYYY','week')`);
  check("form: the approved account can work", !kWorks.error, kWorks.error?.message);
  const kOff = await as(ID.mgrA1, `SELECT public.set_team_member_status($1,'inactive')`, [kemi]);
  check("form: after approval a manager can switch it off again", !kOff.error, kOff.error?.message);

  // 9. The Owner's own invitee fills in the form too; rejecting removes the login.
  const rawB = "form-link-raw-owner-0002";
  const oInv = await inviteWithForm(ID.owner, "Sade", "sade@form.test", "storekeeper", rawB);
  check("form: the Owner's invite creates the form", !oInv.error && !!oInv.rows[0].r.onboardingId, oInv.error?.message);
  const sade = await signUp(oInv.rows[0].r);
  const s1 = await statusOf(sade);
  check("form: the Owner's invitee is locked too (not active at once)", s1.status === "pending" && s1.role === null, JSON.stringify(s1));
  await call("anon", null, `SELECT * FROM public.submit_guarantor_on_behalf($1, ${GUARANTOR})`, [rawB]);
  const subB = await call("anon", null, `SELECT * FROM public.submit_onboarding($1,$2::jsonb,$3)`, [
    rawB,
    formFor("Sade", "Form", "sade@form.test"),
    "sade@form.test",
  ]);
  check("form: the Owner's invitee submits", !subB.error, subB.error?.message);
  const rej = await as(ID.owner, `SELECT * FROM public.reject_onboarding($1,'Did not attend the interview')`, [
    oInv.rows[0].r.onboardingId,
  ]);
  check("form: the Owner rejects the form", !rej.error, rej.error?.message);
  check("form: rejecting removes the login", !(await one(`SELECT id FROM auth.users WHERE id = $1`, [sade])));
  const keptInv = await one(`SELECT used_at, user_id FROM public.team_invites WHERE id = $1`, [oInv.rows[0].r.id]);
  check("form: the invite record is kept", !!keptInv?.used_at && keptInv.user_id === null, JSON.stringify(keptInv));
  const reInv = await inviteWithForm(ID.owner, "Sade", "sade@form.test", "storekeeper", "form-link-raw-owner-0003");
  check("form: the email can be invited again", !reInv.error, reInv.error?.message);

  // 10. A repeat or revoked invite closes the earlier form link; links cannot be misused.
  const rawC = "form-link-raw-repeat-0004";
  const c1 = await inviteWithForm(ID.owner, "Dayo", "dayo@form.test", "sales_rep", rawC);
  const c2 = await inviteWithForm(ID.owner, "Dayo", "dayo@form.test", "sales_rep", "form-link-raw-repeat-0005");
  check("form: a repeat invite closes the earlier link", (await onbOf(c1.rows[0].r.onboardingId)).token_revoked === true && !c2.error);
  check("form: the closed link opens nothing", (await call("anon", null, `SELECT * FROM public.get_onboarding_by_token($1)`, [rawC])).rows?.length === 0);
  const rv = await as(ID.owner, `SELECT public.revoke_team_invite($1)`, [c2.rows[0].r.id]);
  check("form: revoking the invite closes its form link", !rv.error && (await onbOf(c2.rows[0].r.onboardingId)).token_revoked === true, rv.error?.message);
  const badHash = await as(ID.owner, `SELECT public.create_team_invite('Z','Z','z@form.test',null,'sales_rep',null,'not-a-hash')`);
  check("form: a malformed link hash is refused", !!badHash.error);
  const rawD = "form-link-raw-signup-0006";
  const dInv = await inviteWithForm(ID.owner, "Ola", "ola@form.test", "sales_rep", rawD);
  const selfSignUp = await db
    .query(`INSERT INTO auth.users (email, raw_user_meta_data) VALUES ('ola@form.test', $1)`, [
      JSON.stringify({ onboarding_id: dInv.rows[0].r.onboardingId, onboarding_token_hash: await hashOf(rawD) }),
    ])
    .then(() => null, (e) => e.message);
  check("form: an invite's form cannot be used for a separate sign-up", /already has an account/.test(selfSignUp ?? ""), selfSignUp ?? "succeeded");
  const mgrMgr = await as(ID.mgrA1, `SELECT public.create_team_invite('M','M','m@form.test',null,'manager',null,$1)`, [
    await hashOf("form-link-raw-mgr-0007"),
  ]);
  check("form: a manager still cannot invite a manager", mgrMgr.error?.code === "42501");

  if (trig === "D") await db.exec(`ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created`);

  console.log(`\nPhase 1 tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  FAIL " + f);
  module.exports.result = { passed, failed: failures.length };
};
