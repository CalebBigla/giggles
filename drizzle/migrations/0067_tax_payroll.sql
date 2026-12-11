-- Phase 3d/3e: tax, payroll and the rest of the Accountant's desk (brief 4.6).
--
-- 1. Tax settings, one row per business. Every rate is a setting (Nigeria Tax Act 2025
--    defaults); the Accountant or the Owner changes them, nobody else.
-- 2. Tax inputs per year that the books cannot know (fixed assets, capital allowances,
--    add-backs, WHT credits), for the company income tax computation.
-- 3. Expense tax: the Accountant classifies each expense (input VAT, WHT, payee TIN,
--    deductible or not). The expense itself is unchanged.
-- 4. Staff pay profiles, payroll runs and payslip lines. PAYE, pension, NHF (chosen per
--    employee, on by default), NSITF and ITF are worked out here, from the settings, and
--    kept on each line so a payslip never changes after the run.
--    Accountant prepares → Owner approves → Accountant (or Owner) marks it paid.
--    Each employee reads their own payslips once the run is paid.
-- 5. Unallocated transfers: money in the company account with no clear customer, until
--    the Accountant matches it (brief 4.2).
-- 6. Bulk confirm: confirm several customer payments and walk-in takings in one review
--    step, all or nothing (brief 4.6).
-- 7. The Accountant reads product costs (cost of sales for company income tax). Before
--    this, only the Owner could; managers, storekeepers and reps still cannot.
-- Nothing existing is changed or removed.

-- ----------------------------------------------------------------------------
-- 0. Helpers
-- ----------------------------------------------------------------------------
-- Who works on tax and payroll: the Owner or the Accountant of the business.
CREATE OR REPLACE FUNCTION app_private.is_books_keeper(p_actor public.users)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT COALESCE(p_actor.role IN ('owner', 'accountant') AND p_actor.status = 'active', FALSE);
$$;
REVOKE ALL ON FUNCTION app_private.is_books_keeper(public.users) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.activities DROP CONSTRAINT IF EXISTS activities_entity_check;
ALTER TABLE public.activities ADD CONSTRAINT activities_entity_check
  CHECK (entity IN ('product', 'sale', 'payment', 'expense', 'remittance', 'stock_request', 'target',
                    'team_member', 'branch', 'inventory', 'settings', 'session', 'customer', 'report', 'exchange', 'order',
                    'payroll'));

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'payment_awaiting_acknowledgement', 'payment_awaiting_confirmation',
    'payment_confirmed', 'payment_declined',
    'onboarding_submitted', 'onboarding_approved', 'onboarding_rejected',
    'guarantor_completed',
    'stock_request_submitted', 'stock_request_approved',
    'stock_request_rejected', 'stock_request_fulfilled',
    'approval_requested', 'approval_approved', 'approval_rejected',
    'report_requested', 'report_approved', 'report_rejected',
    'exchange_requested', 'exchange_approved', 'exchange_rejected', 'exchange_fulfilled',
    'order_submitted', 'order_fulfilled', 'order_cancelled', 'order_voided', 'order_price_changed',
    'order_delivered',
    'payroll_submitted', 'payroll_approved', 'payroll_voided', 'payslip_ready'
  ));
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_entity_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_entity_type_check
  CHECK (entity_type IN ('payment', 'customer_payment', 'onboarding', 'stock_request', 'approval_request', 'report_request',
                         'stock_exchange', 'customer_order', 'walk_in_sale', 'payroll_run'));

-- ----------------------------------------------------------------------------
-- 1. Tax settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tax_settings (
  tenant_id UUID PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  -- Company identity on returns
  tin TEXT,
  rc_number TEXT,
  tax_office TEXT,
  paye_state TEXT NOT NULL DEFAULT 'Lagos',
  year_end_month INTEGER NOT NULL DEFAULT 12 CHECK (year_end_month BETWEEN 1 AND 12),
  -- VAT
  vat_registered BOOLEAN NOT NULL DEFAULT TRUE,
  prices_include_vat BOOLEAN NOT NULL DEFAULT TRUE,
  vat_rate NUMERIC(5,2) NOT NULL DEFAULT 7.5 CHECK (vat_rate BETWEEN 0 AND 100),
  -- Company income tax and development levy
  small_turnover_limit NUMERIC(16,2) NOT NULL DEFAULT 100000000 CHECK (small_turnover_limit >= 0),
  small_assets_limit NUMERIC(16,2) NOT NULL DEFAULT 250000000 CHECK (small_assets_limit >= 0),
  cit_rate NUMERIC(5,2) NOT NULL DEFAULT 30 CHECK (cit_rate BETWEEN 0 AND 100),
  dev_levy_rate NUMERIC(5,2) NOT NULL DEFAULT 4 CHECK (dev_levy_rate BETWEEN 0 AND 100),
  -- PAYE (annual bands: upTo is the top of the band in naira, null = no limit; rate in %)
  paye_bands JSONB NOT NULL DEFAULT '[
    {"upTo": 800000, "rate": 0},
    {"upTo": 3000000, "rate": 15},
    {"upTo": 12000000, "rate": 18},
    {"upTo": 25000000, "rate": 21},
    {"upTo": 50000000, "rate": 23},
    {"upTo": null, "rate": 25}
  ]'::JSONB,
  rent_relief_rate NUMERIC(5,2) NOT NULL DEFAULT 20 CHECK (rent_relief_rate BETWEEN 0 AND 100),
  rent_relief_cap NUMERIC(14,2) NOT NULL DEFAULT 500000 CHECK (rent_relief_cap >= 0),
  minimum_wage_monthly NUMERIC(14,2) NOT NULL DEFAULT 70000 CHECK (minimum_wage_monthly >= 0),
  -- Statutory contributions
  pension_employee_rate NUMERIC(5,2) NOT NULL DEFAULT 8 CHECK (pension_employee_rate BETWEEN 0 AND 100),
  pension_employer_rate NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (pension_employer_rate BETWEEN 0 AND 100),
  nhf_rate NUMERIC(5,2) NOT NULL DEFAULT 2.5 CHECK (nhf_rate BETWEEN 0 AND 100),
  nsitf_rate NUMERIC(5,2) NOT NULL DEFAULT 1 CHECK (nsitf_rate BETWEEN 0 AND 100),
  itf_rate NUMERIC(5,2) NOT NULL DEFAULT 1 CHECK (itf_rate BETWEEN 0 AND 100),
  itf_applies BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);
COMMENT ON TABLE public.tax_settings IS 'Tax and statutory rates per business (Nigeria Tax Act 2025 defaults; the Accountant confirms them)';
INSERT INTO public.tax_settings (tenant_id) SELECT id FROM public.tenants ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. Tax inputs per year
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tax_year_inputs (
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  fixed_assets NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (fixed_assets >= 0),
  capital_allowances NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (capital_allowances >= 0),
  other_income NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (other_income >= 0),
  addbacks NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (addbacks >= 0),
  other_deductions NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (other_deductions >= 0),
  wht_credits NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (wht_credits >= 0),
  note TEXT,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (tenant_id, year)
);
COMMENT ON TABLE public.tax_year_inputs IS 'Figures for the yearly tax computation that the books do not hold';

-- ----------------------------------------------------------------------------
-- 3. Expense tax classification
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expense_tax (
  expense_id TEXT PRIMARY KEY REFERENCES public.expenses(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  vat_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (vat_amount >= 0),
  wht_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (wht_rate BETWEEN 0 AND 100),
  wht_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (wht_amount >= 0),
  payee_name TEXT,
  payee_tin TEXT,
  deductible BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX IF NOT EXISTS idx_expense_tax_tenant ON public.expense_tax (tenant_id);
COMMENT ON TABLE public.expense_tax IS 'Input VAT, WHT and deductibility of an expense, set by the Accountant';

-- ----------------------------------------------------------------------------
-- 4. Staff pay
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_pay (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  -- Monthly pay
  basic NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (basic >= 0),
  housing NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (housing >= 0),
  transport NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (transport >= 0),
  other_allowances NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (other_allowances >= 0),
  -- Statutory choices (NHF per employee, on by default)
  pension_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  nhf_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  -- Reliefs (yearly)
  annual_rent NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (annual_rent >= 0),
  other_reliefs NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (other_reliefs >= 0),
  -- Identifiers
  employee_number TEXT,
  job_title TEXT,
  start_date DATE,
  tin TEXT,
  pension_pfa TEXT,
  rsa_pin TEXT,
  nhf_number TEXT,
  bank_name TEXT,
  account_number TEXT,
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX IF NOT EXISTS idx_employee_pay_tenant ON public.employee_pay (tenant_id);
COMMENT ON TABLE public.employee_pay IS 'Monthly pay, statutory choices and identifiers per staff member';
COMMENT ON COLUMN public.employee_pay.nhf_enabled IS 'NHF 2.5% of basic is deducted for this employee (chosen per employee, on by default)';

CREATE TABLE IF NOT EXISTS public.payroll_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  period DATE NOT NULL CHECK (EXTRACT(DAY FROM period) = 1),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'paid', 'voided')),
  employees INTEGER NOT NULL DEFAULT 0,
  gross NUMERIC(16,2) NOT NULL DEFAULT 0,
  paye NUMERIC(16,2) NOT NULL DEFAULT 0,
  pension_employee NUMERIC(16,2) NOT NULL DEFAULT 0,
  pension_employer NUMERIC(16,2) NOT NULL DEFAULT 0,
  nhf NUMERIC(16,2) NOT NULL DEFAULT 0,
  nsitf NUMERIC(16,2) NOT NULL DEFAULT 0,
  itf NUMERIC(16,2) NOT NULL DEFAULT 0,
  net NUMERIC(16,2) NOT NULL DEFAULT 0,
  settings JSONB NOT NULL DEFAULT '{}'::JSONB,
  prepared_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  prepared_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  submitted_at TIMESTAMPTZ,
  approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  paid_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ,
  payment_date DATE,
  payment_reference TEXT,
  voided_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  voided_at TIMESTAMPTZ,
  void_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);
-- One live run per month; voided runs stay for the record.
CREATE UNIQUE INDEX IF NOT EXISTS payroll_runs_one_per_period ON public.payroll_runs (tenant_id, period) WHERE status <> 'voided';
COMMENT ON TABLE public.payroll_runs IS 'Monthly payroll: Accountant prepares and submits, Owner approves, then it is paid';
COMMENT ON COLUMN public.payroll_runs.settings IS 'The rates the run was worked out with';

CREATE TABLE IF NOT EXISTS public.payroll_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  job_title TEXT,
  employee_number TEXT,
  basic NUMERIC(14,2) NOT NULL,
  housing NUMERIC(14,2) NOT NULL,
  transport NUMERIC(14,2) NOT NULL,
  other_allowances NUMERIC(14,2) NOT NULL,
  gross NUMERIC(14,2) NOT NULL,
  pension_employee NUMERIC(14,2) NOT NULL,
  nhf NUMERIC(14,2) NOT NULL,
  rent_relief NUMERIC(14,2) NOT NULL,
  other_reliefs NUMERIC(14,2) NOT NULL,
  annual_chargeable NUMERIC(16,2) NOT NULL,
  annual_tax NUMERIC(16,2) NOT NULL,
  paye NUMERIC(14,2) NOT NULL,
  net NUMERIC(14,2) NOT NULL,
  pension_employer NUMERIC(14,2) NOT NULL,
  nsitf NUMERIC(14,2) NOT NULL,
  itf NUMERIC(14,2) NOT NULL,
  pension_enabled BOOLEAN NOT NULL,
  nhf_enabled BOOLEAN NOT NULL,
  tin TEXT,
  pension_pfa TEXT,
  rsa_pin TEXT,
  nhf_number TEXT,
  bank_name TEXT,
  account_number TEXT,
  UNIQUE (run_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_payroll_lines_user ON public.payroll_lines (user_id);
CREATE INDEX IF NOT EXISTS idx_payroll_lines_tenant ON public.payroll_lines (tenant_id);
COMMENT ON TABLE public.payroll_lines IS 'One payslip: pay, deductions and employer costs as worked out when the run was prepared';

-- ----------------------------------------------------------------------------
-- 5. Unallocated transfers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.unallocated_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  received_date DATE NOT NULL,
  payer_name TEXT,
  reference TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'matched', 'voided')),
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  payment_id UUID REFERENCES public.customer_payments(id) ON DELETE SET NULL,
  recorded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  resolved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  void_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_unallocated_transfers_tenant ON public.unallocated_transfers (tenant_id, status);
COMMENT ON TABLE public.unallocated_transfers IS 'Money in the company account with no clear customer, until the Accountant matches it';

-- Payslips: an employee reads a run and its line only once it is paid. These two run
-- with row security off so the run and line policies do not call each other.
CREATE OR REPLACE FUNCTION public.payroll_run_is_paid(p_run_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT EXISTS (SELECT 1 FROM public.payroll_runs WHERE id = p_run_id AND status = 'paid');
$$;
CREATE OR REPLACE FUNCTION public.has_own_payslip(p_run_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
  SELECT EXISTS (SELECT 1 FROM public.payroll_lines WHERE run_id = p_run_id AND user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.payroll_run_is_paid(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_own_payslip(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payroll_run_is_paid(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_own_payslip(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Who reads what (writes only through the RPCs below)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['tax_settings', 'tax_year_inputs', 'expense_tax', 'employee_pay', 'payroll_runs',
                           'payroll_lines', 'unallocated_transfers'] LOOP
    EXECUTE pg_catalog.format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE pg_catalog.format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE pg_catalog.format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE pg_catalog.format('DROP POLICY IF EXISTS %I ON public.%I', t || '_books_read', t);
    EXECUTE pg_catalog.format(
      'CREATE POLICY %I ON public.%I AS PERMISSIVE FOR SELECT TO authenticated
         USING ((SELECT public.get_user_role()) IN (''owner'', ''accountant'') AND tenant_id = (SELECT public.get_user_tenant_id()))',
      t || '_books_read', t);
  END LOOP;
END $$;

-- Each employee reads their own pay profile and their own paid payslips.
DROP POLICY IF EXISTS employee_pay_own_read ON public.employee_pay;
CREATE POLICY employee_pay_own_read ON public.employee_pay AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS payroll_lines_own_read ON public.payroll_lines;
CREATE POLICY payroll_lines_own_read ON public.payroll_lines AS PERMISSIVE FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND public.payroll_run_is_paid(run_id));
DROP POLICY IF EXISTS payroll_runs_own_read ON public.payroll_runs;
CREATE POLICY payroll_runs_own_read ON public.payroll_runs AS PERMISSIVE FOR SELECT TO authenticated
  USING (status = 'paid' AND public.has_own_payslip(id));

-- ----------------------------------------------------------------------------
-- 7. Tax settings RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.rate_or(p_settings JSONB, p_key TEXT, p_current NUMERIC)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v NUMERIC;
BEGIN
  IF NOT (p_settings ? p_key) OR p_settings->>p_key IS NULL THEN RETURN p_current; END IF;
  BEGIN
    v := (p_settings->>p_key)::NUMERIC;
  EXCEPTION WHEN others THEN
    PERFORM app_private.fail('Enter a number', p_key);
  END;
  IF v < 0 THEN PERFORM app_private.fail('Cannot be negative', p_key); END IF;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION app_private.rate_or(JSONB, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;

-- Tax on a yearly chargeable income, band by band.
CREATE OR REPLACE FUNCTION app_private.paye_annual(p_chargeable NUMERIC, p_bands JSONB)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_tax NUMERIC := 0;
  v_lower NUMERIC := 0;
  v_upper NUMERIC;
  b JSONB;
BEGIN
  IF p_chargeable IS NULL OR p_chargeable <= 0 THEN RETURN 0; END IF;
  FOR b IN SELECT e.value FROM pg_catalog.jsonb_array_elements(p_bands) WITH ORDINALITY AS e(value, n) ORDER BY e.n LOOP
    v_upper := NULLIF(b->>'upTo', '')::NUMERIC;
    IF p_chargeable > v_lower THEN
      v_tax := v_tax + (LEAST(p_chargeable, COALESCE(v_upper, p_chargeable)) - v_lower) * (b->>'rate')::NUMERIC / 100;
    END IF;
    EXIT WHEN v_upper IS NULL OR p_chargeable <= v_upper;
    v_lower := v_upper;
  END LOOP;
  RETURN ROUND(v_tax, 2);
END;
$$;
REVOKE ALL ON FUNCTION app_private.paye_annual(NUMERIC, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_tax_settings(p_settings JSONB)
RETURNS public.tax_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.tax_settings;
  v_bands JSONB;
  v_prev NUMERIC := -1;
  v_up NUMERIC;
  b JSONB;
  i INTEGER := 0;
  n INTEGER;
BEGIN
  IF NOT app_private.is_books_keeper(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner changes tax settings');
  END IF;
  INSERT INTO public.tax_settings (tenant_id) VALUES (v_actor.tenant_id) ON CONFLICT DO NOTHING;
  SELECT * INTO v_row FROM public.tax_settings WHERE tenant_id = v_actor.tenant_id FOR UPDATE;

  v_bands := COALESCE(p_settings->'payeBands', v_row.paye_bands);
  IF pg_catalog.jsonb_typeof(v_bands) <> 'array' OR pg_catalog.jsonb_array_length(v_bands) = 0 THEN
    PERFORM app_private.fail('Add at least one tax band', 'payeBands');
  END IF;
  n := pg_catalog.jsonb_array_length(v_bands);
  FOR b IN SELECT e.value FROM pg_catalog.jsonb_array_elements(v_bands) WITH ORDINALITY AS e(value, k) ORDER BY e.k LOOP
    i := i + 1;
    IF (b->>'rate') IS NULL OR (b->>'rate')::NUMERIC < 0 OR (b->>'rate')::NUMERIC > 100 THEN
      PERFORM app_private.fail('Each band needs a rate between 0 and 100', 'payeBands');
    END IF;
    v_up := NULLIF(b->>'upTo', '')::NUMERIC;
    IF i < n AND (v_up IS NULL OR v_up <= v_prev) THEN
      PERFORM app_private.fail('Band limits must go up, and only the last band has no limit', 'payeBands');
    END IF;
    IF i = n AND v_up IS NOT NULL THEN
      PERFORM app_private.fail('The last band must have no upper limit', 'payeBands');
    END IF;
    v_prev := COALESCE(v_up, v_prev);
  END LOOP;

  UPDATE public.tax_settings SET
    tin = CASE WHEN p_settings ? 'tin' THEN NULLIF(TRIM(p_settings->>'tin'), '') ELSE tin END,
    rc_number = CASE WHEN p_settings ? 'rcNumber' THEN NULLIF(TRIM(p_settings->>'rcNumber'), '') ELSE rc_number END,
    tax_office = CASE WHEN p_settings ? 'taxOffice' THEN NULLIF(TRIM(p_settings->>'taxOffice'), '') ELSE tax_office END,
    paye_state = COALESCE(NULLIF(TRIM(p_settings->>'payeState'), ''), paye_state),
    year_end_month = app_private.rate_or(p_settings, 'yearEndMonth', year_end_month)::INTEGER,
    vat_registered = COALESCE((p_settings->>'vatRegistered')::BOOLEAN, vat_registered),
    prices_include_vat = COALESCE((p_settings->>'pricesIncludeVat')::BOOLEAN, prices_include_vat),
    vat_rate = app_private.rate_or(p_settings, 'vatRate', vat_rate),
    small_turnover_limit = app_private.rate_or(p_settings, 'smallTurnoverLimit', small_turnover_limit),
    small_assets_limit = app_private.rate_or(p_settings, 'smallAssetsLimit', small_assets_limit),
    cit_rate = app_private.rate_or(p_settings, 'citRate', cit_rate),
    dev_levy_rate = app_private.rate_or(p_settings, 'devLevyRate', dev_levy_rate),
    paye_bands = v_bands,
    rent_relief_rate = app_private.rate_or(p_settings, 'rentReliefRate', rent_relief_rate),
    rent_relief_cap = app_private.rate_or(p_settings, 'rentReliefCap', rent_relief_cap),
    minimum_wage_monthly = app_private.rate_or(p_settings, 'minimumWageMonthly', minimum_wage_monthly),
    pension_employee_rate = app_private.rate_or(p_settings, 'pensionEmployeeRate', pension_employee_rate),
    pension_employer_rate = app_private.rate_or(p_settings, 'pensionEmployerRate', pension_employer_rate),
    nhf_rate = app_private.rate_or(p_settings, 'nhfRate', nhf_rate),
    nsitf_rate = app_private.rate_or(p_settings, 'nsitfRate', nsitf_rate),
    itf_rate = app_private.rate_or(p_settings, 'itfRate', itf_rate),
    itf_applies = COALESCE((p_settings->>'itfApplies')::BOOLEAN, itf_applies),
    updated_by = v_actor.id,
    updated_at = pg_catalog.now()
  WHERE tenant_id = v_actor.tenant_id
  RETURNING * INTO v_row;

  PERFORM app_private.audit(v_actor, 'Tax settings updated', 'Tax and statutory rates', 'settings',
    v_actor.tenant_id::TEXT, p_settings);
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.save_tax_settings(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_tax_settings(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.save_tax_year_inputs(
  p_year INTEGER, p_fixed_assets NUMERIC, p_capital_allowances NUMERIC, p_other_income NUMERIC,
  p_addbacks NUMERIC, p_other_deductions NUMERIC, p_wht_credits NUMERIC, p_note TEXT
)
RETURNS public.tax_year_inputs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.tax_year_inputs;
BEGIN
  IF NOT app_private.is_books_keeper(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner enters tax figures');
  END IF;
  IF p_year IS NULL OR p_year < 2000 OR p_year > 2100 THEN PERFORM app_private.fail('Choose a year', 'year'); END IF;
  IF LEAST(COALESCE(p_fixed_assets, 0), COALESCE(p_capital_allowances, 0), COALESCE(p_other_income, 0),
           COALESCE(p_addbacks, 0), COALESCE(p_other_deductions, 0), COALESCE(p_wht_credits, 0)) < 0 THEN
    PERFORM app_private.fail('Amounts cannot be negative');
  END IF;
  INSERT INTO public.tax_year_inputs (tenant_id, year, fixed_assets, capital_allowances, other_income, addbacks,
                                      other_deductions, wht_credits, note, updated_by, updated_at)
  VALUES (v_actor.tenant_id, p_year, COALESCE(p_fixed_assets, 0), COALESCE(p_capital_allowances, 0),
          COALESCE(p_other_income, 0), COALESCE(p_addbacks, 0), COALESCE(p_other_deductions, 0),
          COALESCE(p_wht_credits, 0), NULLIF(TRIM(p_note), ''), v_actor.id, pg_catalog.now())
  ON CONFLICT (tenant_id, year) DO UPDATE SET
    fixed_assets = EXCLUDED.fixed_assets, capital_allowances = EXCLUDED.capital_allowances,
    other_income = EXCLUDED.other_income, addbacks = EXCLUDED.addbacks,
    other_deductions = EXCLUDED.other_deductions, wht_credits = EXCLUDED.wht_credits, note = EXCLUDED.note,
    updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Tax figures updated', 'Year ' || p_year, 'settings', p_year::TEXT,
    pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.save_tax_year_inputs(INTEGER, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_tax_year_inputs(INTEGER, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.classify_expense_tax(
  p_expense_id TEXT, p_vat_amount NUMERIC, p_wht_rate NUMERIC, p_payee_name TEXT, p_payee_tin TEXT, p_deductible BOOLEAN
)
RETURNS public.expense_tax
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_expense public.expenses;
  v_row public.expense_tax;
  v_vat NUMERIC := COALESCE(p_vat_amount, 0);
  v_rate NUMERIC := COALESCE(p_wht_rate, 0);
BEGIN
  IF NOT app_private.is_books_keeper(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner classifies expenses for tax');
  END IF;
  SELECT * INTO v_expense FROM public.expenses WHERE id = p_expense_id AND tenant_id = v_actor.tenant_id;
  IF NOT FOUND THEN PERFORM app_private.fail('Expense not found'); END IF;
  IF v_vat < 0 OR v_vat >= v_expense.amount THEN
    PERFORM app_private.fail('VAT must be less than the expense amount', 'vatAmount');
  END IF;
  IF v_rate < 0 OR v_rate > 100 THEN PERFORM app_private.fail('Enter a rate between 0 and 100', 'whtRate'); END IF;
  IF v_rate > 0 AND TRIM(COALESCE(p_payee_name, '')) = '' THEN
    PERFORM app_private.fail('Name who was paid, for the WHT schedule', 'payeeName');
  END IF;

  INSERT INTO public.expense_tax (expense_id, tenant_id, vat_amount, wht_rate, wht_amount, payee_name, payee_tin,
                                  deductible, updated_by, updated_at)
  VALUES (v_expense.id, v_actor.tenant_id, v_vat, v_rate, ROUND((v_expense.amount - v_vat) * v_rate / 100, 2),
          NULLIF(TRIM(p_payee_name), ''), NULLIF(TRIM(p_payee_tin), ''), COALESCE(p_deductible, TRUE),
          v_actor.id, pg_catalog.now())
  ON CONFLICT (expense_id) DO UPDATE SET
    vat_amount = EXCLUDED.vat_amount, wht_rate = EXCLUDED.wht_rate, wht_amount = EXCLUDED.wht_amount,
    payee_name = EXCLUDED.payee_name, payee_tin = EXCLUDED.payee_tin, deductible = EXCLUDED.deductible,
    updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Expense classified for tax', v_expense.description, 'expense', v_expense.id,
    pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.classify_expense_tax(TEXT, NUMERIC, NUMERIC, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.classify_expense_tax(TEXT, NUMERIC, NUMERIC, TEXT, TEXT, BOOLEAN) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. Staff pay RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_employee_pay(p_user_id UUID, p_profile JSONB)
RETURNS public.employee_pay
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_staff public.users;
  v_onb JSONB;
  v_row public.employee_pay;
  v_basic NUMERIC := app_private.rate_or(p_profile, 'basic', 0);
BEGIN
  IF NOT app_private.is_books_keeper(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner sets staff pay');
  END IF;
  SELECT * INTO v_staff FROM public.users WHERE id = p_user_id AND tenant_id = v_actor.tenant_id;
  IF NOT FOUND THEN PERFORM app_private.fail('Staff member not found'); END IF;
  IF v_basic <= 0 AND COALESCE((p_profile->>'active')::BOOLEAN, TRUE) THEN
    PERFORM app_private.fail('Enter the monthly basic salary', 'basic');
  END IF;
  IF COALESCE(p_profile->>'accountNumber', '') <> '' AND p_profile->>'accountNumber' !~ '^[0-9]{10}$' THEN
    PERFORM app_private.fail('Account number is 10 digits', 'accountNumber');
  END IF;

  -- Fill blanks from the staff onboarding form (bank, job, start date).
  SELECT o.data || pg_catalog.jsonb_build_object('jobTitle', o.job_title, 'employeeId', o.employee_id,
                                                 'startDate', o.start_date)
    INTO v_onb FROM public.onboardings o WHERE o.user_id = v_staff.id ORDER BY o.created_at DESC LIMIT 1;
  v_onb := COALESCE(v_onb, '{}'::JSONB);

  INSERT INTO public.employee_pay AS e (user_id, tenant_id, active, basic, housing, transport, other_allowances,
    pension_enabled, nhf_enabled, annual_rent, other_reliefs, employee_number, job_title, start_date, tin,
    pension_pfa, rsa_pin, nhf_number, bank_name, account_number, updated_by, updated_at)
  VALUES (
    v_staff.id, v_actor.tenant_id,
    COALESCE((p_profile->>'active')::BOOLEAN, TRUE),
    v_basic,
    app_private.rate_or(p_profile, 'housing', 0),
    app_private.rate_or(p_profile, 'transport', 0),
    app_private.rate_or(p_profile, 'otherAllowances', 0),
    COALESCE((p_profile->>'pensionEnabled')::BOOLEAN, TRUE),
    COALESCE((p_profile->>'nhfEnabled')::BOOLEAN, TRUE),
    app_private.rate_or(p_profile, 'annualRent', 0),
    app_private.rate_or(p_profile, 'otherReliefs', 0),
    COALESCE(NULLIF(TRIM(p_profile->>'employeeNumber'), ''), NULLIF(v_onb->>'employeeId', '')),
    COALESCE(NULLIF(TRIM(p_profile->>'jobTitle'), ''), NULLIF(v_onb->>'jobTitle', '')),
    COALESCE(NULLIF(p_profile->>'startDate', '')::DATE, NULLIF(v_onb->>'startDate', '')::DATE),
    COALESCE(NULLIF(TRIM(p_profile->>'tin'), ''), NULLIF(v_onb->>'tin', '')),
    COALESCE(NULLIF(TRIM(p_profile->>'pensionPfa'), ''), NULLIF(v_onb->>'pensionPfa', '')),
    COALESCE(NULLIF(TRIM(p_profile->>'rsaPin'), ''), NULLIF(v_onb->>'rsaPin', '')),
    COALESCE(NULLIF(TRIM(p_profile->>'nhfNumber'), ''), NULLIF(v_onb->>'nhfNumber', '')),
    COALESCE(NULLIF(TRIM(p_profile->>'bankName'), ''), NULLIF(v_onb->>'bankName', '')),
    COALESCE(NULLIF(TRIM(p_profile->>'accountNumber'), ''), NULLIF(v_onb->>'accountNumber', '')),
    v_actor.id, pg_catalog.now())
  ON CONFLICT (user_id) DO UPDATE SET
    active = EXCLUDED.active, basic = EXCLUDED.basic, housing = EXCLUDED.housing, transport = EXCLUDED.transport,
    other_allowances = EXCLUDED.other_allowances, pension_enabled = EXCLUDED.pension_enabled,
    nhf_enabled = EXCLUDED.nhf_enabled, annual_rent = EXCLUDED.annual_rent, other_reliefs = EXCLUDED.other_reliefs,
    employee_number = EXCLUDED.employee_number, job_title = EXCLUDED.job_title, start_date = EXCLUDED.start_date,
    tin = EXCLUDED.tin, pension_pfa = EXCLUDED.pension_pfa, rsa_pin = EXCLUDED.rsa_pin,
    nhf_number = EXCLUDED.nhf_number, bank_name = EXCLUDED.bank_name, account_number = EXCLUDED.account_number,
    updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_row;

  -- Amounts are kept out of the audit log; it says what changed, not the salary.
  PERFORM app_private.audit(v_actor, 'Staff pay updated', app_private.full_name(v_staff.id), 'payroll',
    v_staff.id::TEXT, pg_catalog.jsonb_build_object('nhfEnabled', v_row.nhf_enabled,
      'pensionEnabled', v_row.pension_enabled, 'active', v_row.active));
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.save_employee_pay(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_employee_pay(UUID, JSONB) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Payroll runs
-- ----------------------------------------------------------------------------
-- Works out every line of a run from the pay profiles and the current settings.
CREATE OR REPLACE FUNCTION app_private.fill_payroll_run(p_run public.payroll_runs)
RETURNS public.payroll_runs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  s public.tax_settings;
  v_run public.payroll_runs;
BEGIN
  INSERT INTO public.tax_settings (tenant_id) VALUES (p_run.tenant_id) ON CONFLICT DO NOTHING;
  SELECT * INTO s FROM public.tax_settings WHERE tenant_id = p_run.tenant_id;
  DELETE FROM public.payroll_lines WHERE run_id = p_run.id;

  INSERT INTO public.payroll_lines (run_id, tenant_id, user_id, name, role, job_title, employee_number,
    basic, housing, transport, other_allowances, gross, pension_employee, nhf, rent_relief, other_reliefs,
    annual_chargeable, annual_tax, paye, net, pension_employer, nsitf, itf, pension_enabled, nhf_enabled,
    tin, pension_pfa, rsa_pin, nhf_number, bank_name, account_number)
  SELECT p_run.id, p_run.tenant_id, c.user_id, c.name, c.role, c.job_title, c.employee_number,
         c.basic, c.housing, c.transport, c.other_allowances, c.gross, c.pension_ee, c.nhf, c.rent_relief,
         c.other_reliefs, c.chargeable, c.annual_tax, ROUND(c.annual_tax / 12, 2),
         c.gross - c.pension_ee - c.nhf - ROUND(c.annual_tax / 12, 2),
         c.pension_er, c.nsitf, c.itf, c.pension_enabled, c.nhf_enabled,
         c.tin, c.pension_pfa, c.rsa_pin, c.nhf_number, c.bank_name, c.account_number
    FROM (
      SELECT b.*,
             CASE WHEN b.gross <= s.minimum_wage_monthly THEN 0
                  ELSE app_private.paye_annual(b.chargeable, s.paye_bands) END AS annual_tax
        FROM (
          SELECT a.*,
                 GREATEST(a.gross * 12 - (a.pension_ee + a.nhf) * 12 - a.rent_relief - a.other_reliefs, 0) AS chargeable
            FROM (
              SELECT e.user_id, app_private.full_name(u.id) AS name, u.role, e.job_title, e.employee_number,
                     e.basic, e.housing, e.transport, e.other_allowances,
                     e.basic + e.housing + e.transport + e.other_allowances AS gross,
                     CASE WHEN e.pension_enabled
                          THEN ROUND((e.basic + e.housing + e.transport) * s.pension_employee_rate / 100, 2) ELSE 0 END AS pension_ee,
                     CASE WHEN e.pension_enabled
                          THEN ROUND((e.basic + e.housing + e.transport) * s.pension_employer_rate / 100, 2) ELSE 0 END AS pension_er,
                     CASE WHEN e.nhf_enabled THEN ROUND(e.basic * s.nhf_rate / 100, 2) ELSE 0 END AS nhf,
                     LEAST(ROUND(e.annual_rent * s.rent_relief_rate / 100, 2), s.rent_relief_cap) AS rent_relief,
                     e.other_reliefs,
                     ROUND((e.basic + e.housing + e.transport + e.other_allowances) * s.nsitf_rate / 100, 2) AS nsitf,
                     CASE WHEN s.itf_applies
                          THEN ROUND((e.basic + e.housing + e.transport + e.other_allowances) * s.itf_rate / 100, 2) ELSE 0 END AS itf,
                     e.pension_enabled, e.nhf_enabled, e.tin, e.pension_pfa, e.rsa_pin, e.nhf_number, e.bank_name, e.account_number
                FROM public.employee_pay e
                JOIN public.users u ON u.id = e.user_id
               WHERE e.tenant_id = p_run.tenant_id AND e.active AND u.status = 'active'
                 AND (e.start_date IS NULL OR e.start_date <= (p_run.period + INTERVAL '1 month - 1 day')::DATE)
            ) a
        ) b
    ) c;

  UPDATE public.payroll_runs r SET
    employees = t.n, gross = t.gross, paye = t.paye, pension_employee = t.pe, pension_employer = t.per,
    nhf = t.nhf, nsitf = t.nsitf, itf = t.itf, net = t.net,
    settings = pg_catalog.to_jsonb(s) - 'tenant_id' - 'updated_by' - 'updated_at' - 'tin' - 'rc_number' - 'tax_office',
    prepared_at = pg_catalog.now()
    FROM (SELECT pg_catalog.count(*)::INTEGER AS n, COALESCE(SUM(gross), 0) AS gross, COALESCE(SUM(paye), 0) AS paye,
                 COALESCE(SUM(pension_employee), 0) AS pe, COALESCE(SUM(pension_employer), 0) AS per,
                 COALESCE(SUM(nhf), 0) AS nhf, COALESCE(SUM(nsitf), 0) AS nsitf, COALESCE(SUM(itf), 0) AS itf,
                 COALESCE(SUM(net), 0) AS net
            FROM public.payroll_lines WHERE run_id = p_run.id) t
   WHERE r.id = p_run.id
  RETURNING r.* INTO v_run;
  RETURN v_run;
END;
$$;
REVOKE ALL ON FUNCTION app_private.fill_payroll_run(public.payroll_runs) FROM PUBLIC, anon, authenticated;

-- Prepare (or work out again) the draft payroll for a month.
CREATE OR REPLACE FUNCTION public.prepare_payroll_run(p_period DATE, p_idempotency_key UUID DEFAULT NULL)
RETURNS public.payroll_runs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_prior JSONB := app_private.replay(p_idempotency_key, 'prepare_payroll_run');
  v_period DATE := pg_catalog.date_trunc('month', p_period)::DATE;
  v_run public.payroll_runs;
BEGIN
  IF v_prior IS NOT NULL THEN RETURN pg_catalog.jsonb_populate_record(NULL::public.payroll_runs, v_prior); END IF;
  IF NOT app_private.is_books_keeper(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner prepares payroll');
  END IF;
  IF p_period IS NULL THEN PERFORM app_private.fail('Choose a month', 'period'); END IF;
  IF v_period > pg_catalog.date_trunc('month', app_private.today(v_actor.tenant_id))::DATE + INTERVAL '1 month' THEN
    PERFORM app_private.fail('Payroll can be prepared up to next month', 'period');
  END IF;

  SELECT * INTO v_run FROM public.payroll_runs
   WHERE tenant_id = v_actor.tenant_id AND period = v_period AND status <> 'voided' FOR UPDATE;
  IF FOUND AND v_run.status <> 'draft' THEN
    PERFORM app_private.fail('Payroll for this month is already ' || v_run.status || '. Void it to prepare it again', 'period');
  END IF;
  IF NOT FOUND THEN
    INSERT INTO public.payroll_runs (tenant_id, period, prepared_by)
    VALUES (v_actor.tenant_id, v_period, v_actor.id) RETURNING * INTO v_run;
  ELSE
    UPDATE public.payroll_runs SET prepared_by = v_actor.id WHERE id = v_run.id RETURNING * INTO v_run;
  END IF;

  v_run := app_private.fill_payroll_run(v_run);
  IF v_run.employees = 0 THEN
    PERFORM app_private.fail('No staff have pay set up yet. Add their pay under Staff pay first', 'period');
  END IF;
  PERFORM app_private.audit(v_actor, 'Payroll prepared', pg_catalog.to_char(v_period, 'FMMonth YYYY'), 'payroll',
    v_run.id::TEXT, pg_catalog.jsonb_build_object('employees', v_run.employees, 'gross', v_run.gross, 'net', v_run.net));
  PERFORM app_private.remember(p_idempotency_key, 'prepare_payroll_run', pg_catalog.to_jsonb(v_run));
  RETURN v_run;
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_payroll_run(DATE, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prepare_payroll_run(DATE, UUID) TO authenticated;

-- The Accountant sends the draft to the Owner. An Owner who prepares it may approve straight away.
CREATE OR REPLACE FUNCTION public.submit_payroll_run(p_run_id UUID)
RETURNS public.payroll_runs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_run public.payroll_runs;
BEGIN
  IF NOT app_private.is_books_keeper(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner submits payroll');
  END IF;
  SELECT * INTO v_run FROM public.payroll_runs WHERE id = p_run_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payroll not found'); END IF;
  IF v_run.status <> 'draft' THEN PERFORM app_private.fail('Only a draft payroll can be submitted'); END IF;
  -- Work it out again so the Owner approves today's figures.
  v_run := app_private.fill_payroll_run(v_run);
  IF v_run.employees = 0 THEN PERFORM app_private.fail('This payroll has no staff'); END IF;
  UPDATE public.payroll_runs SET status = 'submitted', submitted_at = pg_catalog.now()
   WHERE id = v_run.id RETURNING * INTO v_run;
  PERFORM app_private.notify_owners(v_run.tenant_id, 'payroll_submitted', 'payroll_run', v_run.id::TEXT,
    'Payroll for ' || pg_catalog.to_char(v_run.period, 'FMMonth YYYY') || ' is ready for your approval: '
      || v_run.employees || ' staff, net pay ₦' || pg_catalog.to_char(v_run.net, 'FM999,999,999,990.00'));
  PERFORM app_private.audit(v_actor, 'Payroll submitted for approval', pg_catalog.to_char(v_run.period, 'FMMonth YYYY'),
    'payroll', v_run.id::TEXT, pg_catalog.jsonb_build_object('net', v_run.net));
  RETURN v_run;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_payroll_run(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_payroll_run(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_payroll_run(p_run_id UUID)
RETURNS public.payroll_runs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_run public.payroll_runs;
BEGIN
  IF v_actor.role <> 'owner' THEN PERFORM app_private.deny('Only the owner approves payroll'); END IF;
  SELECT * INTO v_run FROM public.payroll_runs WHERE id = p_run_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payroll not found'); END IF;
  IF v_run.status NOT IN ('draft', 'submitted') THEN PERFORM app_private.fail('This payroll is already ' || v_run.status); END IF;
  IF v_run.status = 'draft' THEN
    v_run := app_private.fill_payroll_run(v_run);
    IF v_run.employees = 0 THEN PERFORM app_private.fail('This payroll has no staff'); END IF;
  END IF;
  UPDATE public.payroll_runs SET status = 'approved', approved_by = v_actor.id, approved_at = pg_catalog.now(),
                                 submitted_at = COALESCE(submitted_at, pg_catalog.now())
   WHERE id = v_run.id RETURNING * INTO v_run;
  INSERT INTO public.notifications (tenant_id, recipient_id, type, entity_type, entity_id, message)
  SELECT v_run.tenant_id, u.id, 'payroll_approved', 'payroll_run', v_run.id::TEXT,
         'Payroll for ' || pg_catalog.to_char(v_run.period, 'FMMonth YYYY') || ' is approved. Pay staff and mark it paid'
    FROM public.users u WHERE u.tenant_id = v_run.tenant_id AND u.role = 'accountant' AND u.status = 'active';
  PERFORM app_private.audit(v_actor, 'Payroll approved', pg_catalog.to_char(v_run.period, 'FMMonth YYYY'), 'payroll',
    v_run.id::TEXT, pg_catalog.jsonb_build_object('net', v_run.net, 'employees', v_run.employees));
  RETURN v_run;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_payroll_run(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_payroll_run(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_payroll_paid(p_run_id UUID, p_payment_date DATE, p_reference TEXT)
RETURNS public.payroll_runs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_run public.payroll_runs;
BEGIN
  IF NOT app_private.is_books_keeper(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner marks payroll paid');
  END IF;
  SELECT * INTO v_run FROM public.payroll_runs WHERE id = p_run_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payroll not found'); END IF;
  IF v_run.status <> 'approved' THEN PERFORM app_private.fail('The owner approves payroll before it is paid'); END IF;
  IF p_payment_date IS NULL OR p_payment_date > app_private.today(v_actor.tenant_id) THEN
    PERFORM app_private.fail('Enter the date staff were paid (not in the future)', 'paymentDate');
  END IF;
  UPDATE public.payroll_runs SET status = 'paid', paid_by = v_actor.id, paid_at = pg_catalog.now(),
                                 payment_date = p_payment_date, payment_reference = NULLIF(TRIM(p_reference), '')
   WHERE id = v_run.id RETURNING * INTO v_run;
  INSERT INTO public.notifications (tenant_id, recipient_id, type, entity_type, entity_id, message)
  SELECT v_run.tenant_id, l.user_id, 'payslip_ready', 'payroll_run', v_run.id::TEXT,
         'Your payslip for ' || pg_catalog.to_char(v_run.period, 'FMMonth YYYY') || ' is ready'
    FROM public.payroll_lines l WHERE l.run_id = v_run.id;
  PERFORM app_private.audit(v_actor, 'Payroll paid', pg_catalog.to_char(v_run.period, 'FMMonth YYYY'), 'payroll',
    v_run.id::TEXT, pg_catalog.jsonb_build_object('net', v_run.net, 'paymentDate', p_payment_date,
      'reference', v_run.payment_reference));
  RETURN v_run;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_payroll_paid(UUID, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_payroll_paid(UUID, DATE, TEXT) TO authenticated;

-- Void with a reason (kept for the record). A paid run only by the Owner.
CREATE OR REPLACE FUNCTION public.void_payroll_run(p_run_id UUID, p_reason TEXT)
RETURNS public.payroll_runs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_run public.payroll_runs;
BEGIN
  IF NOT app_private.is_books_keeper(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner voids payroll');
  END IF;
  IF LENGTH(TRIM(COALESCE(p_reason, ''))) < 3 THEN PERFORM app_private.fail('Give a reason', 'reason'); END IF;
  SELECT * INTO v_run FROM public.payroll_runs WHERE id = p_run_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Payroll not found'); END IF;
  IF v_run.status = 'voided' THEN PERFORM app_private.fail('This payroll is already voided'); END IF;
  IF v_run.status = 'paid' AND v_actor.role <> 'owner' THEN
    PERFORM app_private.deny('Only the owner voids a payroll that was paid');
  END IF;
  UPDATE public.payroll_runs SET status = 'voided', voided_by = v_actor.id, voided_at = pg_catalog.now(),
                                 void_reason = TRIM(p_reason)
   WHERE id = v_run.id RETURNING * INTO v_run;
  IF v_actor.role = 'accountant' THEN
    PERFORM app_private.notify_owners(v_run.tenant_id, 'payroll_voided', 'payroll_run', v_run.id::TEXT,
      'Payroll for ' || pg_catalog.to_char(v_run.period, 'FMMonth YYYY') || ' was voided: ' || TRIM(p_reason));
  END IF;
  PERFORM app_private.audit(v_actor, 'Payroll voided', pg_catalog.to_char(v_run.period, 'FMMonth YYYY'), 'payroll',
    v_run.id::TEXT, pg_catalog.jsonb_build_object('reason', TRIM(p_reason)));
  RETURN v_run;
END;
$$;
REVOKE ALL ON FUNCTION public.void_payroll_run(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_payroll_run(UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. Unallocated transfers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_unallocated_transfer(
  p_amount NUMERIC, p_received_date DATE, p_payer_name TEXT, p_reference TEXT, p_note TEXT,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS public.unallocated_transfers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_prior JSONB := app_private.replay(p_idempotency_key, 'record_unallocated_transfer');
  v_row public.unallocated_transfers;
BEGIN
  IF v_prior IS NOT NULL THEN RETURN pg_catalog.jsonb_populate_record(NULL::public.unallocated_transfers, v_prior); END IF;
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner records money received in the company account');
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN PERFORM app_private.fail('Amount must be greater than zero', 'amount'); END IF;
  IF TRIM(COALESCE(p_reference, '')) = '' THEN PERFORM app_private.fail('Enter the bank reference', 'reference'); END IF;
  IF p_received_date IS NULL OR p_received_date > app_private.today(v_actor.tenant_id) THEN
    PERFORM app_private.fail('Enter a valid date (not in the future)', 'receivedDate');
  END IF;
  INSERT INTO public.unallocated_transfers (tenant_id, amount, received_date, payer_name, reference, note, recorded_by)
  VALUES (v_actor.tenant_id, p_amount, p_received_date, NULLIF(TRIM(p_payer_name), ''), TRIM(p_reference),
          NULLIF(TRIM(p_note), ''), v_actor.id)
  RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Unallocated transfer recorded', COALESCE(v_row.payer_name, v_row.reference),
    'payment', v_row.id::TEXT, pg_catalog.jsonb_build_object('amount', v_row.amount, 'reference', v_row.reference));
  PERFORM app_private.remember(p_idempotency_key, 'record_unallocated_transfer', pg_catalog.to_jsonb(v_row));
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.record_unallocated_transfer(NUMERIC, DATE, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_unallocated_transfer(NUMERIC, DATE, TEXT, TEXT, TEXT, UUID) TO authenticated;

-- Match to a customer: it becomes a confirmed transfer on their account (the same path
-- as "Record payment received"), and leaves the Unallocated list.
CREATE OR REPLACE FUNCTION public.match_unallocated_transfer(p_transfer_id UUID, p_customer_id UUID)
RETURNS public.unallocated_transfers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.unallocated_transfers;
  v_payment public.customer_payments;
BEGIN
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner matches transfers');
  END IF;
  SELECT * INTO v_row FROM public.unallocated_transfers WHERE id = p_transfer_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Transfer not found'); END IF;
  IF v_row.status <> 'open' THEN PERFORM app_private.fail('This transfer is already ' || v_row.status); END IF;
  v_payment := public.record_received_payment(p_customer_id, v_row.amount, 'transfer', v_row.reference,
    v_row.received_date, CONCAT_WS(' · ', 'Matched from unallocated', v_row.payer_name, v_row.note), NULL);
  UPDATE public.unallocated_transfers SET status = 'matched', customer_id = p_customer_id, payment_id = v_payment.id,
                                          resolved_by = v_actor.id, resolved_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.match_unallocated_transfer(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_unallocated_transfer(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.void_unallocated_transfer(p_transfer_id UUID, p_reason TEXT)
RETURNS public.unallocated_transfers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_row public.unallocated_transfers;
BEGIN
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner voids transfers');
  END IF;
  IF LENGTH(TRIM(COALESCE(p_reason, ''))) < 3 THEN PERFORM app_private.fail('Give a reason', 'reason'); END IF;
  SELECT * INTO v_row FROM public.unallocated_transfers WHERE id = p_transfer_id AND tenant_id = v_actor.tenant_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM app_private.fail('Transfer not found'); END IF;
  IF v_row.status <> 'open' THEN PERFORM app_private.fail('This transfer is already ' || v_row.status); END IF;
  UPDATE public.unallocated_transfers SET status = 'voided', void_reason = TRIM(p_reason),
                                          resolved_by = v_actor.id, resolved_at = pg_catalog.now()
   WHERE id = v_row.id RETURNING * INTO v_row;
  PERFORM app_private.audit(v_actor, 'Unallocated transfer voided', COALESCE(v_row.payer_name, v_row.reference),
    'payment', v_row.id::TEXT, pg_catalog.jsonb_build_object('amount', v_row.amount, 'reason', v_row.void_reason));
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.void_unallocated_transfer(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_unallocated_transfer(UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. Bulk confirm: one review step, all or nothing
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_money_batch(
  p_payment_ids UUID[], p_walk_in_order_ids UUID[], p_idempotency_key UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
  v_prior JSONB := app_private.replay(p_idempotency_key, 'confirm_money_batch');
  v_id UUID;
  v_count INTEGER := 0;
  v_total NUMERIC := 0;
  v_amount NUMERIC;
  v_result JSONB;
BEGIN
  IF v_prior IS NOT NULL THEN RETURN v_prior; END IF;
  IF NOT app_private.is_money_confirmer(v_actor) THEN
    PERFORM app_private.deny('Only the accountant or the owner can confirm money');
  END IF;
  IF COALESCE(pg_catalog.cardinality(p_payment_ids), 0) + COALESCE(pg_catalog.cardinality(p_walk_in_order_ids), 0) = 0 THEN
    PERFORM app_private.fail('Choose what to confirm');
  END IF;
  FOREACH v_id IN ARRAY COALESCE(p_payment_ids, ARRAY[]::UUID[]) LOOP
    SELECT amount INTO v_amount FROM public.customer_payments WHERE id = v_id AND tenant_id = v_actor.tenant_id;
    PERFORM public.confirm_customer_payment(v_id);
    v_count := v_count + 1;
    v_total := v_total + COALESCE(v_amount, 0);
  END LOOP;
  FOREACH v_id IN ARRAY COALESCE(p_walk_in_order_ids, ARRAY[]::UUID[]) LOOP
    SELECT COALESCE(SUM(line_total), 0) INTO v_amount FROM public.sales
     WHERE order_id = v_id AND tenant_id = v_actor.tenant_id AND money_status = 'pending';
    PERFORM public.confirm_walk_in_sale(v_id, NULL);
    v_count := v_count + 1;
    v_total := v_total + COALESCE(v_amount, 0);
  END LOOP;
  v_result := pg_catalog.jsonb_build_object('count', v_count, 'total', v_total);
  PERFORM app_private.audit(v_actor, 'Money confirmed in bulk',
    v_count || ' item' || CASE WHEN v_count > 1 THEN 's' ELSE '' END || ' · ₦' || pg_catalog.to_char(v_total, 'FM999,999,999,990.00'),
    'payment', NULL, v_result);
  PERFORM app_private.remember(p_idempotency_key, 'confirm_money_batch', v_result);
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.confirm_money_batch(UUID[], UUID[], UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_money_batch(UUID[], UUID[], UUID) TO authenticated;

-- New businesses get tax settings with the defaults.
CREATE OR REPLACE FUNCTION app_private.tenant_tax_settings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.tax_settings (tenant_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_private.tenant_tax_settings() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS tenants_tax_settings ON public.tenants;
CREATE TRIGGER tenants_tax_settings AFTER INSERT ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION app_private.tenant_tax_settings();

-- The Accountant needs cost prices for cost of sales in the tax computation.
CREATE OR REPLACE FUNCTION public.get_product_costs()
RETURNS TABLE (product_id UUID, unit_cost NUMERIC)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  v_actor public.users := app_private.actor();
BEGIN
  IF v_actor.role NOT IN ('owner', 'accountant') THEN
    PERFORM app_private.deny('Only the Owner and the accountant can see cost prices');
  END IF;
  RETURN QUERY SELECT p.id, p.unit_cost FROM public.products p WHERE p.tenant_id = v_actor.tenant_id;
END;
$$;
