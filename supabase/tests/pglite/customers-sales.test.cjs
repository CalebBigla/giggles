// Customer assignment, discounts and promo goods. Runs after the RPC tests and uses
// their fixture. Every call runs as role `authenticated` with auth.uid() set.
module.exports = async function customersSales(db, { ID, tenantA }) {
  let passed = 0;
  const failures = [];
  const check = (name, cond, detail = "") => { if (cond) passed++; else failures.push(`${name}${detail ? " — " + detail : ""}`); };

  async function asPlain(userId, sql, params = []) {
    try {
      return await db.transaction(async (tx) => {
        await tx.exec(`SET LOCAL ROLE authenticated`);
        await tx.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId]);
        return { rows: (await tx.query(sql, params)).rows };
      });
    } catch (e) {
      return { error: { message: e.message, code: e.code, hint: e.hint } };
    }
  }
  const as = require("./visit-helper.cjs").withVisit(db, asPlain);
  const ok = (name, r) => { check(name, !r.error, r.error && `${r.error.code} ${r.error.message}`); return r.rows?.[0]; };
  const err = (name, r, { code, hint, includes } = {}) => {
    const e = r.error;
    check(name, !!e && (!code || e.code === code) && (!hint || e.hint === hint) && (!includes || e.message.includes(includes)),
      e ? `${e.code} [${e.hint}] ${e.message}` : "expected an error, call succeeded");
  };
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];
  const DENY = { code: "42501" };
  const close = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;
  const period = (await one(`SELECT to_char(CURRENT_DATE,'YYYY-MM') p`)).p;

  // A second rep in Ikeja, so reassignment can stay within a branch.
  const repA3 = "00000000-0000-0000-0000-000000000021";
  await db.exec(`
    ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created;
    UPDATE public.users SET branch_id = '${ID.brA2}' WHERE id = '${ID.skA2}'; -- the RPC tests moved this storekeeper
    INSERT INTO auth.users (id, email) VALUES ('${repA3}', 'rep3@a.test');
    INSERT INTO public.users (id, tenant_id, first_name, last_name, email, role, status, branch_id, manager_id)
    VALUES ('${repA3}', '${tenantA}', 'Tola', 'Rep', 'rep3@a.test', 'sales_rep', 'active', '${ID.brA1}', '${ID.mgrA1}');
  `);

  const product = ok("setup: regular product", await as(ID.owner,
    `SELECT * FROM public.create_product('Soap Carton','soap-c','Wipes','Carton',1000,600,5,null)`));
  const onHand = async (productId, branchId = ID.brA1) =>
    (await one(`SELECT quantity_on_hand q FROM public.inventory_records WHERE branch_id=$1 AND product_id=$2`, [branchId, productId]))?.q;
  ok("setup: stock in Ikeja", await as(ID.owner,
    `SELECT public.add_stock($1,$2,500,null,null,'2028-01-01',false,null,null)`, [ID.brA1, product.id]));
  ok("setup: stock in Lekki", await as(ID.owner,
    `SELECT public.add_stock($1,$2,100,null,null,'2028-01-01',false,null,null)`, [ID.brA2, product.id]));

  const items = (...lines) => JSON.stringify(lines);
  const line = (extra = {}) => ({ product_id: product.id, quantity: 2, ...extra });
  const walkIn = (userId, itemsJson, key = null, branch = ID.brA1) => as(userId,
    `SELECT * FROM public.record_sale($1,CURRENT_DATE,null,'Walk-in','',$2::jsonb,$3)`, [branch, itemsJson, key]);
  // A rep's sale is a customer order the branch storekeeper fulfils (20261116100000).
  const order = async (repId, customerId, itemsJson, keeper = ID.skA1) => {
    const placed = await as(repId, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [customerId, itemsJson]);
    if (placed.error) return placed;
    const done = await as(keeper, `SELECT * FROM public.fulfil_customer_order($1)`, [placed.rows[0].id]);
    if (done.error) return done;
    // Phase 3 flow (0066): the rep confirms delivery; only then is it supplied (a debt).
    const delivered = await as(repId, `SELECT * FROM public.acknowledge_customer_order($1)`, [placed.rows[0].id]);
    if (delivered.error) return delivered;
    return { rows: (await db.query(`SELECT * FROM public.sales WHERE order_id=$1 ORDER BY created_at`, [placed.rows[0].id])).rows };
  };
  const shop = ok("setup: a customer for repA1", await as(ID.repA1,
    `SELECT * FROM public.create_customer('Corner Shop','Kemi','0805 999 0100',null,'Ikeja')`));

  // ---------------- discounts ----------------
  const plain = ok("order: a rep's order at list price", await order(ID.repA1, shop.id, items(line())));
  check("order: server sets the list price", close(plain.unit_price, 1000) && close(plain.line_total, 2000) && plain.status === "completed", JSON.stringify(plain));
  const pct = ok("record_sale: percentage discount", await walkIn(ID.owner, items(line({ discount_type: "percent", discount_value: 10 }))));
  check("discount: 10% of a 2,000 line is 200", close(pct.discount_amount, 200) && close(pct.line_total, 1800), JSON.stringify(pct));
  check("discount: entered value is kept", pct.discount_type === "percent" && close(pct.discount_value, 10));
  const amt = ok("record_sale: amount discount", await walkIn(ID.owner, items(line({ discount_type: "amount", discount_value: 150 }))));
  check("discount: amount comes off the line, not each unit", close(amt.discount_amount, 150) && close(amt.line_total, 1850), JSON.stringify(amt));
  const rounded = ok("record_sale: percentage rounds to kobo", await walkIn(ID.owner,
    items({ product_id: product.id, quantity: 1, discount_type: "percent", discount_value: 33.33 })));
  check("discount: 33.33% of 1,000", close(rounded.line_total, 666.7), JSON.stringify(rounded));
  const zero = ok("record_sale: a zero discount is no discount", await walkIn(ID.owner, items(line({ discount_type: "amount", discount_value: 0 }))));
  check("discount: zero stores nothing", zero.discount_type === null && zero.discount_value === null && close(zero.discount_amount, 0));

  err("discount: percentage above 100", await walkIn(ID.owner, items(line({ discount_type: "percent", discount_value: 101 }))), { hint: "items" });
  err("discount: amount above the line", await walkIn(ID.owner, items(line({ discount_type: "amount", discount_value: 2001 }))), { hint: "items" });
  err("discount: negative", await walkIn(ID.owner, items(line({ discount_type: "amount", discount_value: -5 }))), { hint: "items" });
  err("discount: unknown type", await walkIn(ID.owner, items(line({ discount_type: "free", discount_value: 5 }))), { hint: "items" });

  err("set_max_rep_discount: rep cannot", await as(ID.repA1, `SELECT public.set_max_rep_discount(50)`), DENY);
  err("set_max_rep_discount: above 100", await as(ID.owner, `SELECT public.set_max_rep_discount(101)`));
  ok("set_max_rep_discount: owner", await as(ID.owner, `SELECT public.set_max_rep_discount(10)`));
  const listOnly = ok("rep discount: an order ignores a discount and stays at list price",
    await order(ID.repA1, shop.id, items(line({ discount_type: "percent", discount_value: 5 }))));
  check("rep discount: no discount on the line", close(listOnly?.discount_amount, 0) && close(listOnly?.line_total, 2000), JSON.stringify(listOnly));
  err("manager discount: refused", await walkIn(ID.mgrA1, items(line({ discount_type: "amount", discount_value: 1 }))), { includes: "Only the Owner" });
  ok("discount: owner up to 100%", await walkIn(ID.owner, items(line({ discount_type: "percent", discount_value: 100 }))));
  ok("set_max_rep_discount: remove the limit", await as(ID.owner, `SELECT public.set_max_rep_discount(null)`));

  // The Owner discounts a rep's sale afterwards; it stays the rep's sale.
  err("apply_sale_discount: rep cannot", await as(ID.repA1, `SELECT * FROM public.apply_sale_discount($1,'percent',10)`, [plain.id]), DENY);
  err("apply_sale_discount: manager cannot", await as(ID.mgrA1, `SELECT * FROM public.apply_sale_discount($1,'percent',10)`, [plain.id]), DENY);
  err("apply_sale_discount: above 100%", await as(ID.owner, `SELECT * FROM public.apply_sale_discount($1,'percent',101)`, [plain.id]), { hint: "discount" });
  err("apply_sale_discount: above the line", await as(ID.owner, `SELECT * FROM public.apply_sale_discount($1,'amount',2001)`, [plain.id]), { hint: "discount" });
  err("apply_sale_discount: no type", await as(ID.owner, `SELECT * FROM public.apply_sale_discount($1,null,5)`, [plain.id]), { hint: "discountType" });
  const disc = ok("apply_sale_discount: owner, 10% on a rep's sale", await as(ID.owner, `SELECT * FROM public.apply_sale_discount($1,'percent',10)`, [plain.id]));
  check("apply_sale_discount: line total after discount", close(disc?.discount_amount, 200) && close(disc?.line_total, 1800) && disc?.sales_rep_id === ID.repA1, JSON.stringify(disc));
  const changed = ok("apply_sale_discount: change to an amount", await as(ID.owner, `SELECT * FROM public.apply_sale_discount($1,'amount',500)`, [plain.id]));
  check("apply_sale_discount: amount replaces percentage", changed?.discount_type === "amount" && close(changed?.line_total, 1500), JSON.stringify(changed));
  const cleared = ok("apply_sale_discount: clear", await as(ID.owner, `SELECT * FROM public.apply_sale_discount($1,null,0)`, [plain.id]));
  check("apply_sale_discount: cleared back to list price", cleared?.discount_type === null && close(cleared?.line_total, 2000), JSON.stringify(cleared));
  ok("apply_sale_discount: final 10%", await as(ID.owner, `SELECT * FROM public.apply_sale_discount($1,'percent',10)`, [plain.id]));
  check("apply_sale_discount: audited", (await one(`SELECT count(*)::int n FROM public.activities WHERE entity_id=$1 AND action LIKE 'Sale discount%'`, [plain.id])).n === 4);

  // Everything that adds up sales counts the discounted figure.
  const repLines = await one(`SELECT sum(quantity * unit_price)::numeric gross, sum(line_total)::numeric net FROM public.sales
     WHERE sales_rep_id=$1 AND product_id=$2`, [ID.repA1, product.id]);
  check("discount: reduces rep sales", Number(repLines.net) < Number(repLines.gross));
  const remit = await one(`SELECT app_private.rep_total_sales($1,$2,$3) n, public.get_rep_total_sales($2,$3) m`, [tenantA, ID.repA1, period]);
  const allNet = await one(`SELECT COALESCE(sum(line_total),0)::numeric n FROM public.sales WHERE sales_rep_id=$1 AND customer_id IS NULL AND status='completed' AND to_char(sale_date,'YYYY-MM')=$2`, [ID.repA1, period]);
  check("discount: rep remittance total is net of discounts", close(remit.n, allNet.n) && close(remit.m, allNet.n), `${remit.n} vs ${allNet.n}`);

  // Server rules
  const before = await onHand(product.id);
  const key = "abcdabcd-5555-4555-8555-abcdabcdabcd";
  ok("record_sale: first call with a key", await walkIn(ID.owner, items(line()), key));
  const replay = ok("record_sale: repeat with the same key", await walkIn(ID.owner, items(line()), key));
  const afterRepeat = await onHand(product.id);
  check("record_sale: repeat does not sell twice", afterRepeat === before - 2 && close(replay?.line_total, 2000), `before ${before} after ${afterRepeat}`);
  const multi = await walkIn(ID.owner, items(line(), line({ quantity: 1 })));
  check("record_sale: lines of one order share an order id", multi.rows?.length === 2 && multi.rows[0].order_id === multi.rows[1].order_id);
  err("record_sale: a rep records no walk-ins", await walkIn(ID.repA1, items(line())), DENY);
  err("record_sale: a storekeeper records no sales", await walkIn(ID.skA1, items(line())), DENY);
  err("record_sale: manager at another branch", await walkIn(ID.mgrA1, items(line()), null, ID.brA2), { hint: "branchId" });
  err("record_sale: walk-in name required", await as(ID.owner,
    `SELECT * FROM public.record_sale($1,CURRENT_DATE,null,' ',null,$2::jsonb,null)`, [ID.brA1, items(line())]), { hint: "walkInName" });
  err("record_sale: future date", await as(ID.owner,
    `SELECT * FROM public.record_sale($1,CURRENT_DATE + 3,null,'W',null,$2::jsonb,null)`, [ID.brA1, items(line())]), { hint: "saleDate" });
  err("record_sale: other tenant's product", await walkIn(ID.owner, items({ product_id: ID.prodB, quantity: 1 })), { hint: "items" });
  const stockBefore = await onHand(product.id);
  err("record_sale: not enough stock", await walkIn(ID.owner, items(line(), { product_id: product.id, quantity: 99999 })), { hint: "quantity" });
  check("record_sale: a failed line undoes the whole order", (await onHand(product.id)) === stockBefore);

  // Sales are written only through the RPCs.
  const direct = (userId) => as(userId,
    `INSERT INTO public.sales (tenant_id, code, branch_id, sales_rep_id, product_id, quantity, unit_price, sale_date, walk_in_name)
     VALUES ($1,'SAL-direct-'||gen_random_uuid(),$2,$3,$4,1,1000,CURRENT_DATE,'W') RETURNING id`, [tenantA, ID.brA1, userId, product.id]);
  err("direct sale: a rep can't insert one", await direct(ID.repA1), DENY);
  err("direct sale: nor can the Owner", await direct(ID.owner), DENY);

  // ---------------- promo goods ----------------
  const promo = ok("promo: owner adds a promo item", await as(ID.owner,
    `SELECT * FROM public.create_product('Branded Cap','cap-1','Pants','Piece',0,300,5,null,'promo')`));
  check("promo: stored as promo at no price", promo.product_type === "promo" && close(promo.unit_price, 0));
  ok("promo: storekeeper adds a promo item", await as(ID.skA1,
    `SELECT * FROM public.create_product('Branded Pen','pen-1','Pants','Piece',0,50,5,null,'promo')`));
  err("promo: must have no price", await as(ID.owner,
    `SELECT public.create_product('Bad','bad-1','Pants','Piece',100,50,5,null,'promo')`), { hint: "unitPrice" });
  err("regular products still need a price", await as(ID.owner,
    `SELECT public.create_product('Bad','bad-2','Wipes','Piece',0,0,5,null)`), { hint: "unitPrice" });
  err("promo: rep cannot add", await as(ID.repA1,
    `SELECT public.create_product('Bad','bad-3','Pants','Piece',0,0,5,null,'promo')`), DENY);
  ok("promo: can be edited", await as(ID.owner,
    `SELECT public.update_product($1,'Branded Cap','CAP-1','Pants','Piece',0,350,5,null)`, [promo.id]));
  err("promo: an edit cannot give it a price", await as(ID.owner,
    `SELECT public.update_product($1,'Branded Cap','CAP-1','Pants','Piece',100,50,5,null)`, [promo.id]), { hint: "unitPrice" });
  const imported = ok("promo: import cannot reprice it", await as(ID.owner,
    `SELECT public.import_products($1::jsonb,'update',null,null) r`, [JSON.stringify([{ row_number: 1, name: "Cap", sku: "CAP-1", category: "Small", unit: "Piece", unit_price: 500, unit_cost: 100, low_stock_threshold: 5, description: null, opening_quantity: 0 }])]));
  check("promo: import reports the row as failed", imported?.r?.failed === 1 && imported?.r?.updated === 0, JSON.stringify(imported));
  check("promo: price unchanged after import", close((await one(`SELECT unit_price p FROM public.products WHERE id=$1`, [promo.id])).p, 0));

  // Promo stock uses the normal inventory flow.
  ok("promo: stock added like any product", await as(ID.owner,
    `SELECT public.add_stock($1,$2,50,null,null,'2028-01-01',false,null,null)`, [ID.brA1, promo.id]));
  // Reps may order promo items the branch has (20261127100000); this one is cancelled again.
  const promoOrdered = ok("promo: a rep can order an available promo item", await as(ID.repA1,
    `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [shop.id, items(line(), { product_id: promo.id, quantity: 3 })]));
  ok("promo: that order is cancelled", await as(ID.repA1, `SELECT * FROM public.cancel_customer_order($1,'test')`, [promoOrdered?.id]));

  const salesBefore = (await one(`SELECT COALESCE(sum(line_total),0)::numeric n FROM public.sales WHERE sales_rep_id=$1`, [ID.repA1])).n;
  const repSale = ok("promo: the rep's order at list price", await order(ID.repA1, shop.id, items(line())));
  err("add_sale_promo: rep cannot", await as(ID.repA1, `SELECT * FROM public.add_sale_promo($1,$2::jsonb)`, [repSale?.id, items({ product_id: promo.id, quantity: 1 })]), DENY);
  err("add_sale_promo: only promo products", await as(ID.owner, `SELECT * FROM public.add_sale_promo($1,$2::jsonb)`, [repSale?.id, items({ product_id: product.id, quantity: 1 })]), { includes: "not a promo item" });
  const promoAdd = await as(ID.owner, `SELECT * FROM public.add_sale_promo($1,$2::jsonb)`, [repSale?.id, items({ product_id: promo.id, quantity: 3 })]);
  const promoOrder = { rows: [repSale, ...(promoAdd.rows ?? [])].filter(Boolean), error: promoAdd.error };
  check("promo: goes out on a sale", !promoOrder.error && promoOrder.rows?.length === 2, promoOrder.error?.message);
  check("promo: added to the rep's order", promoAdd.rows?.[0]?.sales_rep_id === ID.repA1 && promoAdd.rows?.[0]?.order_id === repSale?.order_id && promoAdd.rows?.[0]?.is_promo === true,
    JSON.stringify(promoAdd.rows?.[0]));
  const promoLine = promoOrder.rows?.find((r) => r.is_promo);
  check("promo: line has no value", close(promoLine?.unit_price, 0) && close(promoLine?.line_total, 0), JSON.stringify(promoLine));
  check("promo: stock falls", (await onHand(promo.id)) === 47);
  const salesAfter = (await one(`SELECT COALESCE(sum(line_total),0)::numeric n FROM public.sales WHERE sales_rep_id=$1`, [ID.repA1])).n;
  check("promo: adds nothing to revenue", close(Number(salesAfter) - Number(salesBefore), 2000), `${salesBefore} → ${salesAfter}`);
  const move = await one(`SELECT type, quantity FROM public.inventory_movements WHERE reference_type='sale' AND reference_id=$1`, [promoLine?.id]);
  check("promo: has its own movement type", move?.type === "promo" && move?.quantity === -3, JSON.stringify(move));
  const paidMove = await one(`SELECT type, quantity FROM public.inventory_movements WHERE reference_type='sale' AND reference_id=$1`, [repSale?.id]);
  check("promo: the order's line left branch stock once, on fulfilment", paidMove?.type === "sale" && paidMove?.quantity === -2, JSON.stringify(paidMove));

  err("promo: needs a sold product alongside", await walkIn(ID.owner, items({ product_id: promo.id, quantity: 1, is_promo: true })), { hint: "items" });
  err("promo: cannot be sold as a normal line", await walkIn(ID.owner, items({ product_id: promo.id, quantity: 1 })), { includes: "is a promo item" });
  err("promo: a regular product cannot be given as promo", await walkIn(ID.owner, items({ product_id: product.id, quantity: 1, is_promo: true })), { includes: "not a promo item" });
  err("promo: cannot take a discount", await walkIn(ID.owner, items(line(), { product_id: promo.id, quantity: 1, is_promo: true, discount_type: "amount", discount_value: 1 })), { includes: "already free" });

  // ---------------- order prices (20261127100000) ----------------
  const place = (repId, customerId, itemsJson) => as(repId, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`, [customerId, itemsJson]);
  const priced = ok("prices: a rep's order", await place(ID.repA1, shop.id, items(line({ quantity: 4 }))));
  const pricedSale = (await one(`SELECT id FROM public.sales WHERE order_id=$1`, [priced?.id]))?.id;
  const reprice = (who, price, reason = "Loyal customer", orderId = priced?.id, saleId = pricedSale) => as(who,
    `SELECT * FROM public.change_order_prices($1,$2::jsonb,$3)`, [orderId, JSON.stringify([{ sale_id: saleId, unit_price: price }]), reason]);
  const saleRow = async (id = pricedSale) => one(`SELECT unit_price, line_total, discount_amount, status FROM public.sales WHERE id=$1`, [id]);
  err("prices: rep cannot", await reprice(ID.repA1, 900), DENY);
  err("prices: storekeeper cannot", await reprice(ID.skA1, 900), DENY);
  err("prices: another branch's manager cannot", await reprice(ID.mgrA2, 900), DENY);
  err("prices: reason required", await reprice(ID.mgrA1, 900, " "), { hint: "reason" });
  err("prices: not above the list price", await reprice(ID.mgrA1, 1200), { hint: "lines", includes: "list price" });
  err("prices: not zero", await reprice(ID.mgrA1, 0), { hint: "lines" });
  ok("prices: the branch manager lowers it while waiting", await reprice(ID.mgrA1, 900));
  const lowered = await saleRow();
  check("prices: the line carries the new price", close(lowered?.unit_price, 900) && close(lowered?.line_total, 3600) && close(lowered?.discount_amount, 0), JSON.stringify(lowered));
  const change = await one(`SELECT list_price, old_price, new_price, changed_by FROM public.order_price_changes WHERE sale_id=$1`, [pricedSale]);
  check("prices: the change is kept", close(change?.list_price, 1000) && close(change?.old_price, 1000) && close(change?.new_price, 900) && change?.changed_by === ID.mgrA1, JSON.stringify(change));
  check("prices: a rep cannot read the changes", Number((await as(ID.repA1, `SELECT count(*) n FROM public.order_price_changes`)).rows?.[0]?.n) === 0);
  check("prices: a storekeeper cannot read the changes", Number((await as(ID.skA1, `SELECT count(*) n FROM public.order_price_changes`)).rows?.[0]?.n) === 0);
  check("prices: the manager reads the change", Number((await as(ID.mgrA1, `SELECT count(*) n FROM public.order_price_changes`)).rows?.[0]?.n) >= 1);
  const lineFor = async (who) => (await as(who, `SELECT lines FROM public.get_customer_orders() WHERE id=$1`, [priced?.id])).rows?.[0]?.lines?.[0];
  const repLine = await lineFor(ID.repA1);
  check("prices: the rep sees only the price", close(repLine?.unit_price, 900) && repLine?.list_price == null, JSON.stringify(repLine));
  const ownerLine = await lineFor(ID.owner);
  check("prices: the Owner sees the list price", close(ownerLine?.list_price, 1000), JSON.stringify(ownerLine));
  const repNote = await one(`SELECT message FROM public.notifications WHERE recipient_id=$1 AND type='order_price_changed' AND entity_id=$2`, [ID.repA1, priced?.id]);
  check("prices: the rep is told the new price", !!repNote && repNote.message.includes("900.00 each") && !/1,000|reduc|discount/i.test(repNote.message), repNote?.message);
  check("prices: the Owner is told when a manager lowers a price", !!(await one(`SELECT 1 x FROM public.notifications WHERE recipient_id=$1 AND type='order_price_changed' AND entity_id=$2`, [ID.owner, priced?.id])));
  const auditSeen = async (who) => Number((await as(who, `SELECT count(*) n FROM public.activities WHERE action='Order prices changed'`)).rows?.[0]?.n);
  check("prices: the audit entry is hidden from the rep", (await auditSeen(ID.repA1)) === 0);
  check("prices: the Owner sees the audit entry", (await auditSeen(ID.owner)) >= 1);
  const balanceBefore = Number((await one(`SELECT public.get_customer_balance($1) b`, [shop.id])).b);
  ok("prices: fulfilled", await as(ID.skA1, `SELECT * FROM public.fulfil_customer_order($1)`, [priced?.id]));
  check("prices: on the way, not yet owed (0066)", close(Number((await one(`SELECT public.get_customer_balance($1) b`, [shop.id])).b) - balanceBefore, 0));
  ok("prices: the rep confirms delivery", await as(ID.repA1, `SELECT * FROM public.acknowledge_customer_order($1)`, [priced?.id]));
  check("prices: the customer owes the new total", close(Number((await one(`SELECT public.get_customer_balance($1) b`, [shop.id])).b) - balanceBefore, 3600));
  ok("prices: the Owner lowers it after fulfilment", await reprice(ID.owner, 800, "Price match"));
  check("prices: after fulfilment the debt follows", close(Number((await one(`SELECT public.get_customer_balance($1) b`, [shop.id])).b) - balanceBefore, 3200));
  const second = await one(`SELECT list_price, old_price FROM public.order_price_changes WHERE sale_id=$1 ORDER BY created_at DESC LIMIT 1`, [pricedSale]);
  check("prices: the list price stays the original", close(second?.list_price, 1000) && close(second?.old_price, 900), JSON.stringify(second));
  err("prices: the same price again", await reprice(ID.owner, 800), { hint: "lines", includes: "already" });
  ok("prices: back up to the list price", await reprice(ID.owner, 1000, "Corrected"));
  err("prices: still never above the list price", await reprice(ID.owner, 1001), { hint: "lines" });
  const dropped = ok("prices: another order", await place(ID.repA1, shop.id, items(line())));
  const droppedSale = (await one(`SELECT id FROM public.sales WHERE order_id=$1`, [dropped?.id]))?.id;
  ok("prices: that order is cancelled", await as(ID.repA1, `SELECT * FROM public.cancel_customer_order($1,'test')`, [dropped?.id]));
  err("prices: not on a cancelled order", await reprice(ID.owner, 900, "x", dropped?.id, droppedSale), { includes: "cancelled" });
  err("prices: a line from another order", await reprice(ID.owner, 900, "x", priced?.id, droppedSale), { hint: "lines" });

  // ---------------- stock to promo (20261127100000) ----------------
  const convert = (who, itemsJson, reason = "Launch giveaway", branch = ID.brA1) => as(who,
    `SELECT public.convert_to_promo($1,$2::jsonb,$3) r`, [branch, itemsJson, reason]);
  const soapBefore = await onHand(product.id);
  err("to promo: rep cannot", await convert(ID.repA1, items({ product_id: product.id, quantity: 10 })), DENY);
  err("to promo: storekeeper cannot", await convert(ID.skA1, items({ product_id: product.id, quantity: 10 })), DENY);
  err("to promo: a manager only in their own branch", await convert(ID.mgrA1, items({ product_id: product.id, quantity: 10 }), "x", ID.brA2), DENY);
  err("to promo: reason required", await convert(ID.mgrA1, items({ product_id: product.id, quantity: 10 }), ""), { hint: "reason" });
  err("to promo: not a promo item", await convert(ID.mgrA1, items({ product_id: promo.id, quantity: 1 })), { includes: "already a promo item" });
  err("to promo: not more than is available", await convert(ID.mgrA1, items({ product_id: product.id, quantity: 100000 })), { hint: "quantity" });
  const converted = ok("to promo: the branch manager moves 10", await convert(ID.mgrA1, items({ product_id: product.id, quantity: 10 })));
  const twinId = converted?.r?.[0]?.promo_product_id;
  const twin = await one(`SELECT name, sku, product_type, unit_price, promo_source_id, status FROM public.products WHERE id=$1`, [twinId]);
  check("to promo: a free promo twin is made", twin?.product_type === "promo" && close(twin?.unit_price, 0) && twin?.promo_source_id === product.id
    && twin?.name === "Soap Carton (Promo)" && twin?.sku === "SOAP-C-PROMO", JSON.stringify(twin));
  check("to promo: the units leave the product", (await onHand(product.id)) === soapBefore - 10);
  check("to promo: and arrive as promo stock", (await onHand(twinId)) === 10);
  const twinLot = await one(`SELECT expiry_date::text e, quantity_remaining q FROM public.stock_batches WHERE product_id=$1`, [twinId]);
  check("to promo: the expiry comes along", twinLot?.e === "2028-01-01" && twinLot?.q === 10, JSON.stringify(twinLot));
  check("to promo: written as promo conversions", Number((await one(`SELECT count(*) n FROM public.inventory_movements WHERE type='promo_conversion' AND product_id IN ($1,$2)`, [product.id, twinId])).n) === 2);
  const again = ok("to promo: the Owner moves 5 more", await convert(ID.owner, items({ product_id: product.id, quantity: 5 })));
  check("to promo: the same twin is used", again?.r?.[0]?.promo_product_id === twinId && (await onHand(twinId)) === 15);
  err("to promo: a rep can't order more promo than is available", await place(ID.repA1, shop.id, items({ product_id: twinId, quantity: 16 })), { includes: "available" });
  const giveaway = ok("to promo: a rep orders the promo item with a sale", await place(ID.repA1, shop.id, items(line(), { product_id: twinId, quantity: 3 })));
  const giveLine = await one(`SELECT id, is_promo, unit_price, status FROM public.sales WHERE order_id=$1 AND product_id=$2`, [giveaway?.id, twinId]);
  check("to promo: the line is free", giveLine?.is_promo === true && close(giveLine?.unit_price, 0) && giveLine?.status === "pending", JSON.stringify(giveLine));
  err("prices: a promo line has no price to change", await reprice(ID.owner, 100, "x", giveaway?.id, giveLine?.id), { includes: "promo item" });
  ok("to promo: the storekeeper fulfils it", await as(ID.skA1, `SELECT * FROM public.fulfil_customer_order($1)`, [giveaway?.id]));
  check("to promo: promo stock falls on fulfilment", (await onHand(twinId)) === 12);
  err("to promo: reps still can't give promo on a walk-in", await walkIn(ID.mgrA1, items(line(), { product_id: twinId, quantity: 1, is_promo: true })), { hint: "items" });

  // ---------------- customer assignment ----------------
  const c1 = ok("create_customer: assigned to the rep who added it", await as(ID.repA1,
    `SELECT * FROM public.create_customer('Assign One','Ada','0805 000 0001',null,'Ikeja')`));
  check("assignment: creator is the assigned rep", c1.assigned_rep_id === ID.repA1 && c1.created_by === ID.repA1);
  const c2 = ok("setup: second customer", await as(ID.repA1,
    `SELECT * FROM public.create_customer('Assign Two','Bola','0805 000 0002',null,'Ikeja')`));
  const sees = async (userId, customerId) => (await as(userId, `SELECT id FROM public.customers WHERE id=$1`, [customerId])).rows?.length === 1;

  check("visibility: assigned rep sees the customer", await sees(ID.repA1, c1.id));
  check("visibility: another rep in the branch does not", !(await sees(repA3, c1.id)));
  check("visibility: storekeeper of the branch does", await sees(ID.skA1, c1.id));
  check("visibility: owner does", await sees(ID.owner, c1.id));
  check("visibility: other tenant does not", !(await sees(ID.repB1, c1.id)));

  err("update_customer: another rep in the branch", await as(repA3,
    `SELECT public.update_customer($1,'X','X','0805 000 0001',null,'x')`, [c1.id]), DENY);
  err("record_customer_payment: not their customer", await as(repA3,
    `SELECT public.record_customer_payment($1,100,'cash',null,CURRENT_DATE,null,null,null)`, [c1.id]), { hint: "customerId" });
  err("place_customer_order: not their customer", await as(repA3, `SELECT * FROM public.place_customer_order($1,$2::jsonb,null,null)`,
    [c1.id, items(line())]), { hint: "customerId" });
  err("record_sale: customer sales go through orders", await as(ID.owner,
    `SELECT * FROM public.record_sale($1,CURRENT_DATE,$2,null,null,$3::jsonb,null)`, [ID.brA1, c1.id, items(line())]), { hint: "customerId" });
  const directCustomer = await as(repA3,
    `INSERT INTO public.sales (tenant_id, code, branch_id, sales_rep_id, product_id, customer_id, quantity, unit_price, sale_date)
     VALUES ($1,'SAL-direct-c',$2,$3,$4,$5,1,1000,CURRENT_DATE) RETURNING id`, [tenantA, ID.brA1, repA3, product.id, c1.id]);
  err("direct sale: not their customer", directCustomer);

  // The old rep builds some history on the account.
  const oldSale = await order(ID.repA1, c1.id, items(line({ quantity: 10 })));
  ok("customer sale: owner discounts it", await as(ID.owner, `SELECT * FROM public.apply_sale_discount($1,'amount',1000)`, [oldSale.rows?.[0]?.id]));
  check("customer sale: recorded with discount", close((await one(`SELECT line_total FROM public.sales WHERE id=$1`, [oldSale.rows?.[0]?.id])).line_total, 9000), oldSale.error?.message);
  const pay = ok("customer payment by old rep", await as(ID.repA1,
    `SELECT * FROM public.record_customer_payment($1,4000,'cash',null,CURRENT_DATE,null,null,null)`, [c1.id]));
  check("customer payment stays with the rep until remitted (0066)", pay?.status === "collected");
  ok("customer payment: the rep remits it", await as(ID.repA1, `SELECT public.remit_cash_to_accountant($1,null)`, [[pay?.id]]));
  check("balance: a waiting payment does not reduce the debt", close((await one(`SELECT public.get_customer_balance($1) b`, [c1.id])).b, 9000));
  ok("customer payment: the Owner confirms it", await as(ID.owner, `SELECT * FROM public.confirm_customer_payment($1)`, [pay?.id]));
  check("balance: counts the discounted order", close((await one(`SELECT public.get_customer_balance($1) b`, [c1.id])).b, 5000));

  const repOwnSales = async (userId) => (await as(userId, `SELECT COALESCE(sum(line_total),0)::numeric n FROM public.sales`)).rows[0].n;
  const oldBefore = await repOwnSales(ID.repA1);
  const newBefore = await repOwnSales(repA3);
  const target = ok("setup: new rep has a target", await as(ID.owner, `SELECT * FROM public.create_target($1,$2,100000)`, [repA3, period]));
  const achieved = async (id) => Number((await one(`SELECT public.get_target_achievement($1) a`, [id])).a);
  const targetBefore = await achieved(target.id);

  err("reassign_customers: rep cannot", await as(ID.repA1, `SELECT * FROM public.reassign_customers($1,$2)`, [[c1.id], repA3]), DENY);
  err("reassign_customers: manager cannot", await as(ID.mgrA1, `SELECT * FROM public.reassign_customers($1,$2)`, [[c1.id], repA3]), DENY);
  err("reassign_customers: not a sales rep", await as(ID.owner, `SELECT * FROM public.reassign_customers($1,$2)`, [[c1.id], ID.skA1]), { hint: "repId" });
  err("reassign_customers: other tenant's rep", await as(ID.owner, `SELECT * FROM public.reassign_customers($1,$2)`, [[c1.id], ID.repB1]), { hint: "repId" });
  err("reassign_customers: no customers", await as(ID.owner, `SELECT * FROM public.reassign_customers($1,$2)`, [[], repA3]), { hint: "customerId" });
  err("reassign_customers: unknown customer undoes the rest", await as(ID.owner, `SELECT * FROM public.reassign_customers($1,$2)`,
    [[c1.id, "00000000-0000-0000-0000-00000000beef"], repA3]), { hint: "customerId" });
  check("reassign_customers: a failed call moves nothing", (await one(`SELECT assigned_rep_id a FROM public.customers WHERE id=$1`, [c1.id])).a === ID.repA1);

  const moved = ok("reassign_customers: owner, same branch", await as(ID.owner, `SELECT * FROM public.reassign_customers($1,$2)`, [[c1.id], repA3]));
  check("reassign_customers: new rep assigned, creator kept", moved?.assigned_rep_id === repA3 && moved?.created_by === ID.repA1);
  const audited = await one(`SELECT count(*)::int n FROM public.activities WHERE action='Customer reassigned' AND entity_id=$1`, [c1.id]);
  check("reassign_customers: audited", audited.n === 1);

  check("after move: old rep can no longer see the customer", !(await sees(ID.repA1, c1.id)));
  check("after move: new rep can", await sees(repA3, c1.id));
  err("after move: old rep cannot edit", await as(ID.repA1, `SELECT public.update_customer($1,'X','X','0805 000 0001',null,'x')`, [c1.id]), DENY);
  err("after move: old rep cannot take payment", await as(ID.repA1,
    `SELECT public.record_customer_payment($1,100,'cash',null,CURRENT_DATE,null,null,null)`, [c1.id]), { hint: "customerId" });

  // What each rep keeps: the rule is that only the customer and ledger move.
  check("after move: old rep keeps their sales", close(await repOwnSales(ID.repA1), oldBefore));
  check("after move: new rep inherits no sales", close(await repOwnSales(repA3), newBefore));
  check("after move: new rep's target does not move", close(await achieved(target.id), targetBefore));
  const owned = await as(ID.repA1, `SELECT id FROM public.sales WHERE customer_id=$1`, [c1.id]);
  check("after move: old rep still reads their past sale", owned.rows?.length === 1);
  const hidden = await as(repA3, `SELECT id FROM public.sales WHERE customer_id=$1`, [c1.id]);
  check("after move: new rep's sales list excludes it", hidden.rows?.length === 0);

  const ledger = ok("get_assigned_customer_ledgers: new rep", await as(repA3, `SELECT public.get_assigned_customer_ledgers() l`));
  check("ledger: new rep gets the full history",
    ledger?.l.sales.some((s) => s.customer_id === c1.id) && ledger?.l.payments.some((p) => p.customer_id === c1.id), JSON.stringify(ledger));
  const oldLedger = ok("get_assigned_customer_ledgers: old rep", await as(ID.repA1, `SELECT public.get_assigned_customer_ledgers() l`));
  check("ledger: old rep no longer gets it", !oldLedger?.l.sales.some((s) => s.customer_id === c1.id));
  check("ledger: old rep keeps other customers", oldLedger?.l !== undefined);
  err("get_assigned_customer_ledgers: not a rep", await as(ID.owner, `SELECT public.get_assigned_customer_ledgers()`), DENY);

  const names = await as(ID.repA1, `SELECT * FROM public.get_former_customer_names()`);
  check("former names: old rep gets the name for their history", names.rows?.some((n) => n.id === c1.id && n.name === "Assign One"), JSON.stringify(names));
  const newRepNames = await as(repA3, `SELECT * FROM public.get_former_customer_names()`);
  check("former names: excludes current customers", !newRepNames.rows?.some((n) => n.id === c1.id));
  const otherRepNames = await as(ID.repA2, `SELECT * FROM public.get_former_customer_names()`);
  check("former names: nothing for a rep who never dealt with them", !otherRepNames.rows?.some((n) => n.id === c1.id));

  // New activity after the move belongs to the new rep.
  const newSale = await order(repA3, c1.id, items(line({ quantity: 5 })));
  check("new sale: recorded by the new rep", newSale.rows?.[0]?.sales_rep_id === repA3, newSale.error?.message);
  check("new sale: counts toward the new rep's target", (await achieved(target.id)) > targetBefore);
  const newPay = ok("new rep collects on the old debt", await as(repA3,
    `SELECT * FROM public.record_customer_payment($1,1000,'cash',null,CURRENT_DATE,null,null,null)`, [c1.id]));
  check("collection: recorded against the new rep", newPay?.received_by === repA3);
  const targetAfterSale = await achieved(target.id);
  check("collection: stays with the rep until remitted (0066)", newPay?.status === "collected");
  ok("collection: the rep remits it", await as(repA3, `SELECT public.remit_cash_to_accountant($1,null)`, [[newPay?.id]]));
  ok("collection: the Owner confirms it", await as(ID.owner, `SELECT * FROM public.confirm_customer_payment($1)`, [newPay?.id]));
  check("collection: does not count toward the sales target", close(await achieved(target.id), targetAfterSale));
  check("collection: reduces the customer's balance", close((await one(`SELECT public.get_customer_balance($1) b`, [c1.id])).b, 9000));

  // Across branches, and a deactivated rep's customers.
  const cross = ok("reassign_customers: to another branch", await as(ID.owner, `SELECT * FROM public.reassign_customers($1,$2)`, [[c2.id], ID.repA2]));
  check("reassign_customers: customer joins the new rep's branch", cross?.branch_id === ID.brA2);
  check("after cross-branch move: old branch's storekeeper loses it", !(await sees(ID.skA1, c2.id)));
  check("after cross-branch move: new branch's storekeeper sees it", await sees(ID.skA2, c2.id));
  ok("deactivate the rep", await as(ID.owner, `SELECT public.set_team_member_status($1,'inactive')`, [ID.repA2]));
  const stays = await one(`SELECT assigned_rep_id a FROM public.customers WHERE id=$1`, [c2.id]);
  check("deactivation: the customer stays until the owner moves it", stays.a === ID.repA2);
  err("reassign_customers: not to an inactive rep", await as(ID.owner, `SELECT * FROM public.reassign_customers($1,$2)`, [[c1.id], ID.repA2]), { hint: "repId" });
  ok("reassign_customers: from a deactivated rep", await as(ID.owner, `SELECT * FROM public.reassign_customers($1,$2)`, [[c2.id], repA3]));
  ok("reactivate the rep", await as(ID.owner, `SELECT public.set_team_member_status($1,'active')`, [ID.repA2]));
  check("reactivation: customers do not return automatically", !(await sees(ID.repA2, c2.id)));

  console.log(`\nCustomer and sale tests: ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  FAIL " + f);
  module.exports.result = { passed, failed: failures.length };
};
