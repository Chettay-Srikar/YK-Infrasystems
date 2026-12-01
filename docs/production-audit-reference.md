# Production Database Audit Reference — YK Infra Systems AMC

> **Status:** Consolidated Read-Only Reference for Staging Reconstruction (`yk-infra-amc-staging`)  
> **Production Policy:** LIVE — READ ONLY. No SQL was executed against Production or Staging to produce this document.  
> **Source Scope:** Consolidated strictly from (1) local repository inspection, (2) verified Production catalog outputs captured during earlier development phases, and (3) completed interactive Production audit summaries supplied by the project owner. Zero SQL definitions were invented from memory.

---

## Status Legend

- **`VERIFIED SUMMARY`** — Audited and confirmed in the completed Production audit summary, but raw export rows/DDL are not yet stored in this repository.
- **`EXACT DEFINITION PRESERVED`** — Exact PostgreSQL catalog metadata or SQL definition was captured verbatim from Production during earlier audit steps and is preserved here.
- **`EXACT DEFINITION NOT PRESERVED`** — Audited in Production, but exact reusable SQL/catalog output is not currently stored in this repository.
- **`NEEDS RECONCILIATION`** — Count or detail differs between earlier captured metadata and the completed Production baseline; must be reconciled from saved audit output before Staging DDL execution.

---

## 1. Verified Production Baseline Summary

| Metric | Production Baseline | Status | Notes |
| --- | --- | --- | --- |
| Public Tables | **16** | `VERIFIED SUMMARY` | 15 client-referenced tables + `quotation_counters` |
| Total Columns (across 16 tables) | **171** | `VERIFIED SUMMARY` / `NEEDS RECONCILIATION` | 148 exact preserved across 13 tables + 22 app/function-inferred across 3 tables + **1 unreconciled column** (see Section 2) |
| Tables with RLS Enabled | **16 / 16** | `VERIFIED SUMMARY` | Confirmed via Q25 cross-check; `rls_forced` per table not preserved |
| RLS Policies | **31** | `VERIFIED SUMMARY` / `EXACT DEFINITION NOT PRESERVED` | All 31 policy names & expressions captured across earlier dumps, but `roles` & `permissive` preserved on 1/31 only (`audit_logs`) |
| Indexes | **34** | `VERIFIED SUMMARY` / `EXACT DEFINITION NOT PRESERVED` | Only 2 `notifications` index DDLs preserved verbatim |
| Custom Triggers (`public`) | **18** | `VERIFIED SUMMARY` / `EXACT DEFINITION PRESERVED` (16/18) | 16 exact `CREATE TRIGGER` DDLs preserved; `audit_customers` & `audit_generators` names preserved (full DDL not pasted) |
| Application Functions | **19 or 20** | `NEEDS RECONCILIATION` | Earlier audit references differ between **19** and **20** unique function names (see Section 4) |
| Views | **2** | `EXACT DEFINITION PRESERVED` | `v_contracts`, `v_visits` (`security_invoker = true`) |
| Materialized Views | **0** | `VERIFIED SUMMARY` | None exist in Production |
| Enum Types | **7** | `NEEDS RECONCILIATION` | 6 exact enums preserved from earlier dumps; **7th enum** not preserved in repo |
| DDL Event Trigger (Auto-RLS) | **1** (enabled) | `VERIFIED SUMMARY` / `EXACT DEFINITION NOT PRESERVED` | Verified enabled; exact trigger name, tags, and function DDL not preserved |
| Storage Buckets & Policies | **0** | `EXACT DEFINITION PRESERVED` | Confirmed empty (`buckets: null`, `storage_policies: null`) |

---

## 2. Complete Table & Column Inventory (16 Public Tables — 171 Columns Total)

| # | Table Name | Column Count | Column Metadata Status | Notes |
| --- | --- | ---: | --- | --- |
| 1 | `amc_contracts` | 14 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved; `numeric` precision/scale not included in earlier query |
| 2 | `audit_logs` | 8 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved |
| 3 | `company_settings` | 13 | `EXACT DEFINITION PRESERVED` | Singleton (`CHECK (id = 1)`) |
| 4 | `invoice_items` | 9 | `EXACT DEFINITION PRESERVED` | `line_total` generated-column expression (`is_generated`/`generation_expression`) `EXACT DEFINITION NOT PRESERVED` |
| 5 | `materials` | 6 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved |
| 6 | `notifications` | 8 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved |
| 7 | `payments` | 10 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved |
| 8 | `profiles` | 6 | `EXACT DEFINITION PRESERVED` | Columns preserved; table constraints (`PK`, `FK → auth.users`) `EXACT DEFINITION NOT PRESERVED` |
| 9 | `quotation_items` | 5 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved |
| 10 | `quotations` | 25 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved |
| 11 | `repair_invoices` | 25 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved |
| 12 | `visit_reports` | 9 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved |
| 13 | `visits` | 10 | `EXACT DEFINITION PRESERVED` | Exact column names/types/defaults preserved |
| 14 | `customers` | 12 *(app-known)* | `EXACT DEFINITION NOT PRESERVED` | Referenced in `src/types/database.ts` (`id, customer_code, name, contact_person, phone, email, address, state, pincode, gst_no, site_location, created_at`); exact catalog dump not preserved |
| 15 | `generators` | 8 *(app-known)* | `EXACT DEFINITION NOT PRESERVED` | Referenced in `src/types/database.ts` (`id, customer_id, manufacturer, model, kva, serial_number, installation_date, created_at`); exact catalog dump not preserved |
| 16 | `quotation_counters` | 2 *(fn-known)* | `EXACT DEFINITION NOT PRESERVED` | Referenced inside `next_quotation_no()` (`fy`, `last_no`); exact catalog dump not preserved |
| — | *Unreconciled delta across tables 14–16 (or unpreserved column)* | **+1** | `NEEDS RECONCILIATION` | `148` preserved + `22` known across tables 14–16 = `170` vs **171** verified Production total (`+1` column must be reconciled from saved Q4/Q25 output — do not invent) |
| **Total** | **16 Public Tables** | **171** | **`VERIFIED SUMMARY`** | Matches Production baseline (`16` tables, `171` columns) |

### Preserved Column Definitions (13 Tables — `EXACT DEFINITION PRESERVED`)

> *Note:* Earlier `information_schema.columns` dumps did not include `numeric_precision`, `numeric_scale`, `is_generated`, or `generation_expression`. Those attributes remain `EXACT DEFINITION NOT PRESERVED` and should be confirmed from your completed Q4 output.

- **`amc_contracts` (14):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `contract_no text NOT NULL DEFAULT ('AMC-'::text || lpad((nextval('contract_seq'::regclass))::text, 4, '0'::text))`, `customer_id uuid NOT NULL`, `generator_id uuid NOT NULL`, `quotation_id uuid`, `renewed_from uuid`, `start_date date NOT NULL`, `end_date date NOT NULL`, `amount numeric NOT NULL`, `visits_count integer NOT NULL`, `default_worker_id uuid`, `terms jsonb NOT NULL DEFAULT '[]'::jsonb`, `status contract_status NOT NULL DEFAULT 'active'::contract_status`, `created_at timestamptz NOT NULL DEFAULT now()`.
- **`audit_logs` (8):** `id bigint NOT NULL DEFAULT nextval('audit_logs_id_seq'::regclass)`, `table_name text NOT NULL`, `record_id text`, `action text NOT NULL`, `old_data jsonb`, `new_data jsonb`, `changed_by uuid DEFAULT auth.uid()`, `changed_at timestamptz NOT NULL DEFAULT now()`.
- **`company_settings` (13):** `id integer NOT NULL DEFAULT 1`, `company_name text NOT NULL`, `address text NOT NULL`, `phone text`, `gst_no text`, `dealer_line text`, `bank_account_no text`, `bank_account_name text`, `bank_name text`, `bank_branch text`, `bank_ifsc text`, `logo_url text`, `default_terms jsonb NOT NULL DEFAULT '[]'::jsonb`.
- **`invoice_items` (9):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `invoice_id uuid NOT NULL`, `material_id uuid`, `name text NOT NULL`, `description text`, `quantity numeric NOT NULL`, `unit text NOT NULL DEFAULT 'nos'::text`, `unit_price numeric NOT NULL`, `line_total numeric` *(verify `GENERATED ALWAYS` expression)*.
- **`materials` (6):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `name text NOT NULL`, `description text`, `unit text NOT NULL DEFAULT 'nos'::text`, `default_price numeric NOT NULL DEFAULT 0`, `is_active boolean NOT NULL DEFAULT true`.
- **`notifications` (8):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `user_id uuid NOT NULL`, `type text NOT NULL`, `title text NOT NULL`, `body text`, `link text`, `is_read boolean NOT NULL DEFAULT false`, `created_at timestamptz NOT NULL DEFAULT now()`.
- **`payments` (10):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `customer_id uuid NOT NULL`, `contract_id uuid`, `invoice_id uuid`, `amount numeric NOT NULL`, `paid_on date NOT NULL DEFAULT today_ist()`, `method text`, `reference text`, `notes text`, `recorded_by uuid DEFAULT auth.uid()`.
- **`profiles` (6):** `id uuid NOT NULL`, `full_name text NOT NULL`, `phone text`, `role user_role NOT NULL DEFAULT 'worker'::user_role`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL DEFAULT now()`.
- **`quotation_items` (5):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `quotation_id uuid NOT NULL`, `sort_order integer NOT NULL DEFAULT 1`, `description text NOT NULL`, `amount numeric NOT NULL`.
- **`quotations` (25):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `quotation_no text NOT NULL DEFAULT next_quotation_no()`, `version integer NOT NULL DEFAULT 1`, `parent_quotation_id uuid`, `status quotation_status NOT NULL DEFAULT 'draft'::quotation_status`, `customer_id uuid NOT NULL`, `generator_id uuid NOT NULL`, `quote_date date NOT NULL DEFAULT today_ist()`, `start_date date NOT NULL`, `end_date date NOT NULL`, `duration_months integer NOT NULL`, `visits_count integer NOT NULL`, `contact_person text`, `contact_phone text`, `tax_rate numeric NOT NULL DEFAULT 18`, `gst_type gst_type NOT NULL DEFAULT 'intra_state'::gst_type`, `subtotal numeric NOT NULL DEFAULT 0`, `cgst numeric NOT NULL DEFAULT 0`, `sgst numeric NOT NULL DEFAULT 0`, `igst numeric NOT NULL DEFAULT 0`, `total numeric NOT NULL DEFAULT 0`, `terms jsonb NOT NULL DEFAULT '[]'::jsonb`, `snapshot jsonb`, `converted_contract_id uuid`, `created_at timestamptz NOT NULL DEFAULT now()`.
- **`repair_invoices` (25):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `invoice_no text`, `status invoice_status NOT NULL DEFAULT 'draft'::invoice_status`, `visit_id uuid`, `contract_id uuid`, `customer_id uuid NOT NULL`, `generator_id uuid`, `repair_description text`, `photo_paths text[] NOT NULL DEFAULT '{}'::text[]`, `technician_remarks text`, `labour_charges numeric NOT NULL DEFAULT 0`, `additional_charges numeric NOT NULL DEFAULT 0`, `tax_rate numeric NOT NULL DEFAULT 18`, `gst_type gst_type NOT NULL DEFAULT 'intra_state'::gst_type`, `materials_total numeric NOT NULL DEFAULT 0`, `subtotal numeric NOT NULL DEFAULT 0`, `cgst numeric NOT NULL DEFAULT 0`, `sgst numeric NOT NULL DEFAULT 0`, `igst numeric NOT NULL DEFAULT 0`, `total numeric NOT NULL DEFAULT 0`, `created_by uuid`, `approved_by uuid`, `approved_at timestamptz`, `rejection_reason text`, `created_at timestamptz NOT NULL DEFAULT now()`.
- **`visit_reports` (9):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `visit_id uuid NOT NULL`, `worker_id uuid NOT NULL`, `remarks text`, `activities jsonb NOT NULL DEFAULT '[]'::jsonb`, `photo_paths text[] NOT NULL DEFAULT '{}'::text[]`, `customer_ack_name text`, `customer_signature_path text`, `submitted_at timestamptz NOT NULL DEFAULT now()`.
- **`visits` (10):** `id uuid NOT NULL DEFAULT gen_random_uuid()`, `contract_id uuid NOT NULL`, `visit_no integer NOT NULL`, `scheduled_date date NOT NULL`, `worker_id uuid`, `status visit_status NOT NULL DEFAULT 'scheduled'::visit_status`, `pending_reason text`, `rescheduled_from date`, `started_at timestamptz`, `completed_at timestamptz`.

---

## 3. Enum Types (7 Queried in Production)

| # | Enum Name | Ordered Labels | Status |
| --- | --- | --- | --- |
| 1 | `contract_status` | `active`, `renewed`, `cancelled` | `EXACT DEFINITION PRESERVED` |
| 2 | `gst_type` | `intra_state`, `inter_state` | `EXACT DEFINITION PRESERVED` |
| 3 | `invoice_status` | `draft`, `submitted`, `approved`, `rejected` | `EXACT DEFINITION PRESERVED` |
| 4 | `quotation_status` | `draft`, `sent`, `approved`, `rejected`, `expired` | `EXACT DEFINITION PRESERVED` |
| 5 | `user_role` | `admin`, `worker` | `EXACT DEFINITION PRESERVED` |
| 6 | `visit_status` | `scheduled`, `assigned`, `in_progress`, `completed`, `pending` | `EXACT DEFINITION PRESERVED` |
| 7 | *(7th enum type)* | *Name, schema, and labels not preserved in this repo* | `NEEDS RECONCILIATION` / `EXACT DEFINITION NOT PRESERVED` |

> **Discrepancy Flagged:** Earlier `public`-schema enum dumps returned **6** enums (`contract_status`, `gst_type`, `invoice_status`, `quotation_status`, `user_role`, `visit_status`), whereas the completed Production audit baseline reports **7** enum types queried. Reconcile whether the 7th enum is in `public` or another schema (e.g., `auth`/`storage`/custom) from the saved enum audit output.

---

## 4. Application Functions Inventory (**19 vs 20 — `NEEDS RECONCILIATION`**)

> **Explicit Function-Count Discrepancy:** Earlier audit references differ between **19** and **20** unique application function names (likely depending on whether overloaded signatures, the auto-RLS event-trigger function, or an `auth`-schema helper is included). Do **not** assume either number until unique `(schema, proname, identity_args)` signatures are reconciled from the saved function audit output.

### A. Functions with Exact SQL Definitions Preserved (12 — `EXACT DEFINITION PRESERVED`)

| # | Function Name | Security Mode & Search Path | Status |
| --- | --- | --- | --- |
| 1 | `public.generate_visits(p_contract uuid)` | `SECURITY DEFINER`, `SET search_path TO 'public'` | `EXACT DEFINITION PRESERVED` |
| 2 | `public.audit_row()` | `SECURITY DEFINER`, `SET search_path TO 'public'` | `EXACT DEFINITION PRESERVED` |
| 3 | `public.visit_guard()` | `SECURITY DEFINER`, `SET search_path TO 'public'` | `EXACT DEFINITION PRESERVED` |
| 4 | `public.next_quotation_no()` | `SECURITY DEFINER`, `SET search_path TO 'public'` | `EXACT DEFINITION PRESERVED` |
| 5 | `public.quotation_totals()` | `SECURITY INVOKER` (no explicit `SET search_path`) | `EXACT DEFINITION PRESERVED` |
| 6 | `public.quotation_lock()` | `SECURITY INVOKER` | `EXACT DEFINITION PRESERVED` |
| 7 | `public.quotation_items_lock()` | `SECURITY INVOKER` | `EXACT DEFINITION PRESERVED` |
| 8 | `public.quotation_items_touch()` | `SECURITY DEFINER`, `SET search_path TO 'public'` | `EXACT DEFINITION PRESERVED` |
| 9 | `public.invoice_totals()` | `SECURITY INVOKER` | `EXACT DEFINITION PRESERVED` |
| 10 | `public.invoice_guard()` | `SECURITY DEFINER`, `SET search_path TO 'public'` | `EXACT DEFINITION PRESERVED` |
| 11 | `public.invoice_items_lock()` | `SECURITY INVOKER` | `EXACT DEFINITION PRESERVED` |
| 12 | `public.invoice_items_touch()` | `SECURITY DEFINER`, `SET search_path TO 'public'` | `EXACT DEFINITION PRESERVED` |

### B. Known Function Names Referenced by Verified Views, Triggers & Policies (6 — `EXACT DEFINITION NOT PRESERVED`)

| # | Function Name | Referenced By | Status |
| --- | --- | --- | --- |
| 13 | `is_admin()` | RLS policies across all 15 tables, `generate_visits`, `visit_guard`, `invoice_guard` | `EXACT DEFINITION NOT PRESERVED` |
| 14 | `today_ist()` | `v_contracts`, `v_visits`, `quotations.quote_date`, `payments.paid_on`, `next_quotation_no` | `EXACT DEFINITION NOT PRESERVED` |
| 15 | `calc_gst(...)` | `quotation_totals()`, `invoice_totals()` | `EXACT DEFINITION NOT PRESERVED` |
| 16 | `my_contract_ids()` | `worker_contracts`, `worker_visits_read`, `worker_reports_read` RLS policies | `EXACT DEFINITION NOT PRESERVED` |
| 17 | `my_customer_ids()` | `worker_customers` RLS policy | `EXACT DEFINITION NOT PRESERVED` |
| 18 | `my_generator_ids()` | `worker_generators` RLS policy | `EXACT DEFINITION NOT PRESERVED` |

### C. Remaining Unreconciled Functions (1–2 functions — `NEEDS RECONCILIATION`)

| # | Placeholder | Status | Notes |
| --- | --- | --- | --- |
| 19–20 | Remaining 1–2 unique application function names (e.g., auto-RLS event trigger function, optional `auth.users` signup helper, or additional utility) | `NEEDS RECONCILIATION` / `EXACT DEFINITION NOT PRESERVED` | Must be reconciled against the full unique function-name list from the completed Production function audit (where source was reviewed for 8 functions) |

### Preserved Function Definitions (`EXACT DEFINITION PRESERVED`)

```sql
-- 1. public.generate_visits(p_contract uuid)
CREATE OR REPLACE FUNCTION public.generate_visits(p_contract uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c amc_contracts%rowtype; total int; i int;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  select * into c from amc_contracts where id = p_contract;
  if not found then raise exception 'contract not found'; end if;
  if exists (select 1 from visits where contract_id = p_contract) then raise exception 'visits already generated'; end if;
  total := c.end_date - c.start_date + 1;
  for i in 0 .. c.visits_count - 1 loop
    insert into visits(contract_id, visit_no, scheduled_date, worker_id, status)
    values (c.id, i + 1, c.start_date + (i * total / c.visits_count), c.default_worker_id,
            case when c.default_worker_id is null then 'scheduled'::visit_status else 'assigned'::visit_status end);
  end loop;
  return c.visits_count;
end $function$;

-- 2. public.audit_row()
CREATE OR REPLACE FUNCTION public.audit_row()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into audit_logs(table_name, record_id, action, old_data, new_data)
  values (tg_table_name, coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id'), tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $function$;

-- 3. public.visit_guard()
CREATE OR REPLACE FUNCTION public.visit_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or is_admin() then return new; end if;
  if (to_jsonb(new) - array['status','pending_reason','started_at','completed_at'])
     is distinct from (to_jsonb(old) - array['status','pending_reason','started_at','completed_at']) then
    raise exception 'Workers may only update visit status, pending reason and timestamps.';
  end if;
  if new.status not in ('in_progress','completed','pending') then raise exception 'Invalid status for worker.'; end if;
  return new;
end $function$;

-- 4. public.next_quotation_no()
CREATE OR REPLACE FUNCTION public.next_quotation_no()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d date := today_ist(); y int; v_fy text; v_n int;
begin
  y := case when extract(month from d) >= 4 then extract(year from d)::int else extract(year from d)::int - 1 end;
  v_fy := lpad((y % 100)::text, 2, '0') || '/' || lpad(((y + 1) % 100)::text, 2, '0');
  insert into quotation_counters(fy, last_no) values (v_fy, 1)
    on conflict (fy) do update set last_no = quotation_counters.last_no + 1
    returning last_no into v_n;
  return 'YK/AMC-' || lpad(v_n::text, 3, '0') || '-' || v_fy;
end $function$;

-- 5. public.quotation_totals()
CREATE OR REPLACE FUNCTION public.quotation_totals()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare s numeric(12,2); g record;
begin
  select coalesce(sum(amount), 0) into s from quotation_items where quotation_id = new.id;
  select * into g from calc_gst(s, new.tax_rate, new.gst_type);
  new.subtotal := s; new.cgst := g.cgst; new.sgst := g.sgst; new.igst := g.igst;
  new.total := s + g.cgst + g.sgst + g.igst;
  return new;
end $function$;

-- 6. public.quotation_lock()
CREATE OR REPLACE FUNCTION public.quotation_lock()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if old.status = 'approved' and (to_jsonb(new) - 'converted_contract_id') is distinct from (to_jsonb(old) - 'converted_contract_id') then
    raise exception 'Approved quotations are frozen. Create a new version instead.';
  end if;
  return new;
end $function$;

-- 7. public.quotation_items_lock()
CREATE OR REPLACE FUNCTION public.quotation_items_lock()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if exists (select 1 from quotations where id = coalesce(case when tg_op = 'DELETE' then old.quotation_id else new.quotation_id end) and status = 'approved') then
    raise exception 'Approved quotations are frozen. Create a new version instead.';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $function$;

-- 8. public.quotation_items_touch()
CREATE OR REPLACE FUNCTION public.quotation_items_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update quotations set id = id where id = case when tg_op = 'DELETE' then old.quotation_id else new.quotation_id end;
  return null;
end $function$;

-- 9. public.invoice_totals()
CREATE OR REPLACE FUNCTION public.invoice_totals()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare s numeric(12,2); g record;
begin
  select coalesce(sum(line_total), 0) into s from invoice_items where invoice_id = new.id;
  new.materials_total := s;
  new.subtotal := s + new.labour_charges + new.additional_charges;
  select * into g from calc_gst(new.subtotal, new.tax_rate, new.gst_type);
  new.cgst := g.cgst; new.sgst := g.sgst; new.igst := g.igst;
  new.total := new.subtotal + g.cgst + g.sgst + g.igst;
  return new;
end $function$;

-- 10. public.invoice_guard()
CREATE OR REPLACE FUNCTION public.invoice_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'UPDATE' and old.status = 'approved' then
    raise exception 'Approved invoices are immutable.';
  end if;
  if auth.uid() is null or is_admin() then
    if tg_op = 'UPDATE' and new.status = 'approved' then
      new.invoice_no  := coalesce(new.invoice_no, 'INV-' || lpad(nextval('invoice_seq')::text, 5, '0'));
      new.approved_by := auth.uid();
      new.approved_at := now();
    end if;
    return new;
  end if;
  -- worker rules
  if new.status not in ('draft','submitted') then raise exception 'Workers cannot set status %', new.status; end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid(); new.invoice_no := null; new.approved_by := null; new.approved_at := null;
  else
    if old.created_by is distinct from auth.uid() or old.status not in ('draft','rejected') then
      raise exception 'This invoice is locked.';
    end if;
    new.created_by := old.created_by; new.invoice_no := old.invoice_no;
    new.approved_by := old.approved_by; new.approved_at := old.approved_at;
  end if;
  return new;
end $function$;

-- 11. public.invoice_items_lock()
CREATE OR REPLACE FUNCTION public.invoice_items_lock()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if exists (select 1 from repair_invoices where id = case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end and status = 'approved') then
    raise exception 'Approved invoices are immutable.';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $function$;

-- 12. public.invoice_items_touch()
CREATE OR REPLACE FUNCTION public.invoice_items_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update repair_invoices set id = id where id = case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end;
  return null;
end $function$;
```

---

## 5. Custom Trigger Inventory (18 Custom Triggers on `public` Tables)

| # | Table | Trigger Name | Trigger Function | Exact DDL Status |
| --- | --- | --- | --- | --- |
| 1 | `amc_contracts` | `audit_amc_contracts` | `audit_row()` | `EXACT DEFINITION PRESERVED` (`AFTER INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 2 | `company_settings` | `audit_company_settings` | `audit_row()` | `EXACT DEFINITION PRESERVED` (`AFTER INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 3 | `customers` | `audit_customers` | `audit_row()` | `VERIFIED SUMMARY` (name & function verified; full `pg_get_triggerdef` string not preserved) |
| 4 | `generators` | `audit_generators` | `audit_row()` | `VERIFIED SUMMARY` (name & function verified; full `pg_get_triggerdef` string not preserved) |
| 5 | `payments` | `audit_payments` | `audit_row()` | `EXACT DEFINITION PRESERVED` (`AFTER INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 6 | `profiles` | `audit_profiles` | `audit_row()` | `EXACT DEFINITION PRESERVED` (`AFTER INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 7 | `quotations` | `audit_quotations` | `audit_row()` | `EXACT DEFINITION PRESERVED` (`AFTER INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 8 | `repair_invoices` | `audit_repair_invoices` | `audit_row()` | `EXACT DEFINITION PRESERVED` (`AFTER INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 9 | `visits` | `audit_visits` | `audit_row()` | `EXACT DEFINITION PRESERVED` (`AFTER INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 10 | `visits` | `trg_visit_guard` | `visit_guard()` | `EXACT DEFINITION PRESERVED` (`BEFORE UPDATE FOR EACH ROW`) |
| 11 | `quotation_items` | `trg_qitems_lock` | `quotation_items_lock()` | `EXACT DEFINITION PRESERVED` (`BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 12 | `quotation_items` | `trg_qitems_touch` | `quotation_items_touch()` | `EXACT DEFINITION PRESERVED` (`AFTER INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 13 | `quotations` | `trg_quotation_a_lock` | `quotation_lock()` | `EXACT DEFINITION PRESERVED` (`BEFORE UPDATE FOR EACH ROW` — alphabetical `_a_` order critical) |
| 14 | `quotations` | `trg_quotation_b_totals` | `quotation_totals()` | `EXACT DEFINITION PRESERVED` (`BEFORE INSERT OR UPDATE FOR EACH ROW` — alphabetical `_b_` order critical) |
| 15 | `invoice_items` | `trg_iitems_lock` | `invoice_items_lock()` | `EXACT DEFINITION PRESERVED` (`BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 16 | `invoice_items` | `trg_iitems_touch` | `invoice_items_touch()` | `EXACT DEFINITION PRESERVED` (`AFTER INSERT OR DELETE OR UPDATE FOR EACH ROW`) |
| 17 | `repair_invoices` | `trg_invoice_a_guard` | `invoice_guard()` | `EXACT DEFINITION PRESERVED` (`BEFORE INSERT OR UPDATE FOR EACH ROW` — alphabetical `_a_` order critical) |
| 18 | `repair_invoices` | `trg_invoice_b_totals` | `invoice_totals()` | `EXACT DEFINITION PRESERVED` (`BEFORE INSERT OR UPDATE FOR EACH ROW` — alphabetical `_b_` order critical) |

> **`auth.users` Trigger Note (`NEEDS RECONCILIATION`):** The 18 triggers above match the Production baseline for `public` tables exactly (`18/18`). Whether any non-`public` signup trigger exists on `auth.users` has not been preserved in this document.

---

## 6. Index Inventory (34 Indexes Identified in Production)

- **Overall Status:** `VERIFIED SUMMARY` (34 indexes identified) / `EXACT DEFINITION NOT PRESERVED` (32 of 34 full `CREATE INDEX` DDLs not stored in repo).
- **Preserved Verbatim (2 — `EXACT DEFINITION PRESERVED`):**
  1. `CREATE UNIQUE INDEX notifications_pkey ON public.notifications USING btree (id)`
  2. `CREATE INDEX notifications_user_id_is_read_idx ON public.notifications USING btree (user_id, is_read)`
- **Constraint-Backed Indexes Implied by Preserved Constraints (not yet preserved as standalone `pg_get_indexdef` DDL):** PKs, UNIQUEs, and the GIST exclusion index `amc_contracts_generator_id_daterange_excl`.
- **Standalone / Non-Constraint Indexes:** `EXACT DEFINITION NOT PRESERVED` (preserve full 34-row output from completed index audit before Staging execution).

---

## 7. Constraints Summary

- **Overall Status:** `VERIFIED SUMMARY` (all table constraints reviewed) / `EXACT DEFINITION PRESERVED` for **12 tables** / `EXACT DEFINITION NOT PRESERVED` for **4 tables** (`customers`, `generators`, `profiles`, `quotation_counters`).

### Preserved Constraints (`EXACT DEFINITION PRESERVED`)
- **`amc_contracts`:** `PRIMARY KEY (id)`, `UNIQUE (contract_no)`, `CHECK (visits_count > 0)`, `CHECK (end_date > start_date)`, `EXCLUDE USING gist (generator_id WITH =, daterange(start_date, end_date, '[]'::text) WITH &&) WHERE ((status <> 'cancelled'::contract_status))`, FKs → `profiles(id)`, `customers(id)`, `generators(id)`, `quotations(id)`, `amc_contracts(id)`.
- **`audit_logs`:** `PRIMARY KEY (id)`.
- **`company_settings`:** `PRIMARY KEY (id)`, `CHECK (id = 1)`.
- **`invoice_items`:** `PRIMARY KEY (id)`, `CHECK (quantity > 0)`, `CHECK (unit_price >= 0)`, FKs → `materials(id)`, `repair_invoices(id) ON DELETE CASCADE`.
- **`materials`:** `PRIMARY KEY (id)`.
- **`notifications`:** `PRIMARY KEY (id)`, FK → `profiles(id) ON DELETE CASCADE`.
- **`payments`:** `PRIMARY KEY (id)`, `CHECK (amount > 0)`, `CHECK (contract_id IS NOT NULL OR invoice_id IS NOT NULL)`, FKs → `profiles(id)`, `customers(id)`, `amc_contracts(id)`, `repair_invoices(id)`.
- **`quotation_items`:** `PRIMARY KEY (id)`, `CHECK (amount >= 0)`, FK → `quotations(id) ON DELETE CASCADE`.
- **`quotations`:** `PRIMARY KEY (id)`, `UNIQUE (quotation_no, version)`, `CHECK (visits_count > 0)`, `CHECK (end_date > start_date)`, FKs → `amc_contracts(id)` *(circular with `amc_contracts.quotation_id`)*, `quotations(id)`, `customers(id)`, `generators(id)`.
- **`repair_invoices`:** `PRIMARY KEY (id)`, `UNIQUE (invoice_no)`, `CHECK (labour_charges >= 0)`, `CHECK (additional_charges >= 0)`, FKs → `amc_contracts(id)`, `profiles(id)` (`created_by`, `approved_by`), `visits(id)`, `generators(id)`, `customers(id)`.
- **`visit_reports`:** `PRIMARY KEY (id)`, `UNIQUE (visit_id)`, FKs → `profiles(id)`, `visits(id) ON DELETE CASCADE`.
- **`visits`:** `PRIMARY KEY (id)`, `UNIQUE (contract_id, visit_no)`, `CHECK (status <> 'pending' OR COALESCE(pending_reason, '') <> '')`, FKs → `profiles(id)`, `amc_contracts(id) ON DELETE CASCADE`.

### Unpreserved Table Constraints (`EXACT DEFINITION NOT PRESERVED`)
- **`customers`:** PK, unique constraints (frontend notes unique `(name, phone)` and possible `customer_code` rule), and any CHECK constraints.
- **`generators`:** PK, FK → `customers(id)` (and delete action), unique `serial_number`, and any CHECK constraints.
- **`profiles`:** PK and FK `id → auth.users(id)` (and delete action).
- **`quotation_counters`:** PK / UNIQUE on `(fy)` (required by `ON CONFLICT (fy)` in `next_quotation_no()`).

---

## 8. Views & Dependencies (2 Views, 0 Materialized Views)

- **Materialized Views:** `0` (`VERIFIED SUMMARY`).
- **Views (`EXACT DEFINITION PRESERVED`):** Both views have `reloptions = ['security_invoker=true']`.
  - **`public.v_contracts`** (16 columns) — depends on `amc_contracts`, `visits`, `today_ist()`, `contract_status`, `visit_status`:
    ```sql
    SELECT id, contract_no, customer_id, generator_id, quotation_id, renewed_from,
           start_date, end_date, amount, visits_count, default_worker_id, terms,
           status, created_at,
           CASE
             WHEN status = 'active'::contract_status AND end_date < today_ist() THEN 'expired'::text
             WHEN status = 'active'::contract_status AND end_date <= (today_ist() + 30) THEN 'expiring_soon'::text
             ELSE status::text
           END AS effective_status,
           (SELECT min(v.scheduled_date)
            FROM visits v
            WHERE v.contract_id = c.id
              AND v.status <> 'completed'::visit_status
              AND v.scheduled_date >= today_ist()) AS next_visit_date
    FROM amc_contracts c;
    ```
  - **`public.v_visits`** (11 columns) — depends on `visits`, `today_ist()`, `visit_status`:
    ```sql
    SELECT id, contract_id, visit_no, scheduled_date, worker_id, status,
           pending_reason, rescheduled_from, started_at, completed_at,
           CASE
             WHEN status <> 'completed'::visit_status AND scheduled_date < today_ist() THEN 'overdue'::text
             ELSE status::text
           END AS effective_status
    FROM visits v;
    ```

---

## 9. RLS & Policy Summary (16/16 Tables Enabled — 31 Policies)

- **RLS Enablement:** `16 / 16` public tables confirmed enabled (`VERIFIED SUMMARY` via Q25). Per-table `relforcerowsecurity` (`FORCE`) flag is `EXACT DEFINITION NOT PRESERVED`.
- **Policy Count:** `31` policies (`VERIFIED SUMMARY`). Expressions (`cmd`, `qual`, `with_check`) were captured for all 31 policies across earlier phases, **but `roles` and `permissive` attributes were only preserved on `audit_logs.admin_read_audit`** (`EXACT DEFINITION NOT PRESERVED` for the remaining 30 policies' `TO <role>` / `PERMISSIVE` clauses).

| Table | Policy Count | Policy Names (Commands) |
| --- | ---: | --- |
| `amc_contracts` | 2 | `admin_all` (ALL), `worker_contracts` (SELECT) |
| `audit_logs` | 1 | `admin_read_audit` (SELECT, `PERMISSIVE`, `TO authenticated`) |
| `company_settings` | 1 | `admin_all` (ALL) |
| `customers` | 2 | `admin_all` (ALL), `worker_customers` (SELECT) |
| `generators` | 2 | `admin_all` (ALL), `worker_generators` (SELECT) |
| `invoice_items` | 2 | `admin_all` (ALL), `worker_iitems_all` (ALL) |
| `materials` | 2 | `admin_all` (ALL), `worker_materials` (SELECT) |
| `notifications` | 3 | `admin_all` (ALL), `own_notifications` (SELECT), `own_notifications_u` (UPDATE) |
| `payments` | 1 | `admin_all` (ALL) |
| `profiles` | 2 | `admin_all` (ALL), `own_profile` (SELECT) |
| `quotation_counters` | 0 | *Default-deny RLS; accessed via `SECURITY DEFINER` function `next_quotation_no()`* |
| `quotation_items` | 1 | `admin_all` (ALL) |
| `quotations` | 1 | `admin_all` (ALL) |
| `repair_invoices` | 4 | `admin_all` (ALL), `worker_inv_ins` (INSERT), `worker_inv_read` (SELECT), `worker_inv_upd` (UPDATE) |
| `visit_reports` | 4 | `admin_all` (ALL), `worker_reports_ins` (INSERT), `worker_reports_read` (SELECT), `worker_reports_upd` (UPDATE) |
| `visits` | 3 | `admin_all` (ALL), `worker_visits_read` (SELECT), `worker_visits_upd` (UPDATE) |
| **Total** | **31** | Matches Production baseline (`31` policies) |

---

## 10. Grants & Privileges Summary

- **Table Grants:** `VERIFIED SUMMARY` / `EXACT DEFINITION NOT PRESERVED` (queried in Production audit; exact role/privilege matrix not stored in repo).
- **Sequence Privileges:** `VERIFIED SUMMARY` / `EXACT DEFINITION NOT PRESERVED` (queried in Production audit; exact sequence grants not stored in repo).
- **Schema Privileges:** `VERIFIED SUMMARY` / `EXACT DEFINITION NOT PRESERVED` (queried in Production audit; exact `public` schema ACL not stored in repo).
- **Function / RPC Execute Privileges:** `EXACT DEFINITION NOT PRESERVED` (critical for `generate_visits(uuid)` and helper functions).

---

## 11. Sequences

- **Overall Status:** `VERIFIED SUMMARY` / `EXACT DEFINITION NOT PRESERVED` (sequence metadata queried in Production audit; exact `pg_sequences` specs not stored in repo).
- **Known Sequence Names (from preserved defaults & functions):**
  1. `contract_seq` (referenced in `amc_contracts.contract_no` default)
  2. `invoice_seq` (referenced in `invoice_guard()`)
  3. `audit_logs_id_seq` (referenced in `audit_logs.id` default)
  - *Any additional sequences (`NEEDS RECONCILIATION` against saved sequence output).*

---

## 12. Extensions

- **Overall Status:** `VERIFIED SUMMARY` / `EXACT DEFINITION NOT PRESERVED`.
- **Known Dependencies from Preserved Definitions:**
  - `btree_gist` (required for `amc_contracts_generator_id_daterange_excl` GIST exclusion constraint)
  - `pgcrypto` (required for `gen_random_uuid()`)
- **Not Preserved:** Complete installed extension list, versions, and target schemas (`public` vs `extensions`).

---

## 13. DDL Event Trigger (Automatic RLS)

- **Status:** `VERIFIED SUMMARY` / `EXACT DEFINITION NOT PRESERVED`.
- **Known Fact:** `1` enabled DDL event trigger for automatic RLS exists in Production.
- **Not Preserved:** Trigger name, event (`ddl_command_end`), tag filter, owner, and backing function DDL.

---

## 14. Storage Findings

- **Status:** `EXACT DEFINITION PRESERVED`.
- **Verified Finding:** `0` Supabase Storage buckets and `0` Storage RLS policies are configured in Production (`{"buckets": null, "storage_policies": null}`). No Storage bucket reconstruction is required for Staging baseline parity.

---

## 15. Known Staging Reconstruction Blockers

Before authoring Staging reconstruction SQL for `yk-infra-amc-staging`, the following exact definitions from the completed Production audit must be preserved locally (without re-running already-completed queries unless a specific item is absent from saved outputs):

1. **Columns, defaults, and constraints for `customers`, `generators`, `quotation_counters`, and `profiles`**, plus resolution of the **`+1` unreconciled column** (`170` accounted vs `171` verified baseline), `numeric(p,s)` precision/scale, and `invoice_items.line_total` generated expression.
2. **Reconciliation of the 7th enum type** (6 preserved vs 7 in baseline).
3. **Reconciliation of the `19` vs `20` unique application function count** and exact SQL source for all unpreserved functions (`is_admin()`, `today_ist()`, `calc_gst(...)`, `my_contract_ids()`, `my_customer_ids()`, `my_generator_ids()`, plus the remaining 1–2 functions).
4. **Full 34-index `CREATE INDEX` definitions** and full `pg_get_triggerdef` strings for `audit_customers` & `audit_generators` (plus confirmation on whether any `auth.users` trigger exists).
5. **`roles` and `permissive` metadata for the 30 RLS policies** where only `cmd`/`qual`/`with_check` were previously preserved, plus exact `relforcerowsecurity` flags.
6. **Exact Table, View, Sequence, Function, and Schema `GRANT` statements** and sequence definitions (`start_value`, `increment_by`, `data_type`, `OWNED BY`).
7. **Exact extension schemas/versions** and **exact DDL definition of the 1 enabled auto-RLS event trigger**.
