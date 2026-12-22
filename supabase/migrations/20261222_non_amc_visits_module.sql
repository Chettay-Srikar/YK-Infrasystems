-- ==============================================================================
-- Migration: Non-AMC Visits Management Module (`non_amc_visits` & `non_amc_visit_reports`)
-- ==============================================================================
--
-- Target Supabase Projects:
--   1. Staging: YK-Infra-AMC-staging — APPLY FIRST after review
--   2. Production: AMC-SYSTEM — Apply ONLY after Staging verification & explicit approval.
--
-- Safety & Isolation Guarantees:
--   - Does NOT alter `public.visits`, `public.visit_reports`, `public.amc_contracts`,
--     `public.generate_visits(uuid)`, `public.quotations`, `public.repair_invoices`,
--     or `public.materials`.
--   - Adds independent `public.non_amc_visits` and `public.non_amc_visit_reports` tables
--     with strict foreign keys, CHECK constraints, indexes, and RLS policies.
--   - Adds dedicated FY counters & `SECURITY DEFINER` generators for:
--       * Non-AMC Visit Code: `NAMC-001/26-27` (`public.next_non_amc_visit_code()`)
--       * Non-AMC FSR Number: `YK/FSR/001/26-27` (`public.next_non_amc_fsr_no()`)
--   - Adds scoped worker SELECT RLS policies on `customers` and `generators` for
--     customers/generators linked to the worker's assigned Non-AMC visits.
--   - Adds `public.notify_admins_non_amc_fsr(uuid)` so workers safely notify active
--     Admins upon FSR submission without opening direct `notifications` INSERT.

-- ------------------------------------------------------------------------------
-- 1. Atomic Financial-Year Counters (April–March IST)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.non_amc_visit_counters (
  fy text PRIMARY KEY,
  last_no integer NOT NULL DEFAULT 0
);

ALTER TABLE public.non_amc_visit_counters ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.non_amc_fsr_counters (
  fy text PRIMARY KEY,
  last_no integer NOT NULL DEFAULT 0
);

ALTER TABLE public.non_amc_fsr_counters ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.next_non_amc_visit_code()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d date := public.today_ist();
  y int;
  v_fy text;
  v_n int;
begin
  y := case when extract(month from d) >= 4 then extract(year from d)::int else extract(year from d)::int - 1 end;
  v_fy := lpad((y % 100)::text, 2, '0') || '-' || lpad(((y + 1) % 100)::text, 2, '0');
  insert into public.non_amc_visit_counters(fy, last_no) values (v_fy, 1)
    on conflict (fy) do update set last_no = public.non_amc_visit_counters.last_no + 1
    returning last_no into v_n;
  return 'NAMC-' || lpad(v_n::text, 3, '0') || '/' || v_fy;
end $function$;

REVOKE EXECUTE ON FUNCTION public.next_non_amc_visit_code() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_non_amc_visit_code() TO authenticated;

CREATE OR REPLACE FUNCTION public.next_non_amc_fsr_no()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d date := public.today_ist();
  y int;
  v_fy text;
  v_n int;
begin
  y := case when extract(month from d) >= 4 then extract(year from d)::int else extract(year from d)::int - 1 end;
  v_fy := lpad((y % 100)::text, 2, '0') || '-' || lpad(((y + 1) % 100)::text, 2, '0');
  insert into public.non_amc_fsr_counters(fy, last_no) values (v_fy, 1)
    on conflict (fy) do update set last_no = public.non_amc_fsr_counters.last_no + 1
    returning last_no into v_n;
  return 'YK/FSR/' || lpad(v_n::text, 3, '0') || '/' || v_fy;
end $function$;

REVOKE EXECUTE ON FUNCTION public.next_non_amc_fsr_no() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_non_amc_fsr_no() TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. Independent `public.non_amc_visits` Table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.non_amc_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_code text NOT NULL UNIQUE DEFAULT public.next_non_amc_visit_code(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  generator_id uuid REFERENCES public.generators(id) ON DELETE RESTRICT,
  assigned_worker_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  complaint_description text NOT NULL,
  site_address text,
  scheduled_date date NOT NULL,
  scheduled_time text,
  priority text NOT NULL DEFAULT 'urgent',
  visit_type text NOT NULL DEFAULT 'emergency_breakdown',
  status text NOT NULL DEFAULT 'scheduled',
  quotation_id uuid REFERENCES public.quotations(id) ON DELETE SET NULL,
  invoice_id uuid REFERENCES public.repair_invoices(id) ON DELETE SET NULL,
  admin_remarks text,
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT non_amc_visits_complaint_not_blank CHECK (length(btrim(complaint_description)) > 0),
  CONSTRAINT non_amc_visits_priority_check CHECK (priority IN ('urgent', 'high', 'normal')),
  CONSTRAINT non_amc_visits_type_check CHECK (
    visit_type IN ('emergency_breakdown', 'generator_inspection', 'repair_visit', 'other')
  ),
  CONSTRAINT non_amc_visits_status_check CHECK (
    status IN (
      'scheduled',
      'assigned',
      'in_progress',
      'report_submitted',
      'under_admin_review',
      'completed',
      'cancelled'
    )
  )
);

CREATE INDEX IF NOT EXISTS non_amc_visits_customer_idx ON public.non_amc_visits (customer_id);
CREATE INDEX IF NOT EXISTS non_amc_visits_worker_idx ON public.non_amc_visits (assigned_worker_id);
CREATE INDEX IF NOT EXISTS non_amc_visits_status_date_idx ON public.non_amc_visits (status, scheduled_date);
CREATE INDEX IF NOT EXISTS non_amc_visits_priority_idx ON public.non_amc_visits (priority, scheduled_date);

-- Auto-maintain `updated_at` and enforce worker field/status guardrails
CREATE OR REPLACE FUNCTION public.non_amc_visit_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  new.updated_at := now();

  -- Admin (or SQL Editor superuser) has full management permissions
  if auth.uid() is null or public.is_admin() then
    if tg_op = 'UPDATE' and new.status = 'completed' and old.status <> 'completed' then
      new.completed_at := coalesce(new.completed_at, now());
    end if;
    return new;
  end if;

  -- Workers cannot insert Non-AMC visits (also blocked by RLS)
  if tg_op = 'INSERT' then
    raise exception 'Only administrators can schedule Non-AMC visits.';
  end if;

  -- Workers may only update status, started_at, and updated_at on their own assigned visit
  if (to_jsonb(new) - array['status', 'started_at', 'updated_at'])
     is distinct from (to_jsonb(old) - array['status', 'started_at', 'updated_at']) then
    raise exception 'Workers may only update visit status and start timestamp on assigned Non-AMC visits.';
  end if;

  if old.status in ('completed', 'cancelled') then
    raise exception 'Completed or cancelled Non-AMC visits cannot be modified by workers.';
  end if;

  if new.status not in ('in_progress', 'report_submitted') then
    raise exception 'Workers may only set Non-AMC visit status to in_progress or report_submitted.';
  end if;

  return new;
end $function$;

DROP TRIGGER IF EXISTS trg_non_amc_visit_guard ON public.non_amc_visits;
CREATE TRIGGER trg_non_amc_visit_guard
  BEFORE INSERT OR UPDATE ON public.non_amc_visits
  FOR EACH ROW
  EXECUTE FUNCTION public.non_amc_visit_guard();

ALTER TABLE public.non_amc_visits ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'non_amc_visits' AND policyname = 'admin_all'
  ) THEN
    CREATE POLICY "admin_all"
      ON public.non_amc_visits
      FOR ALL
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'non_amc_visits' AND policyname = 'worker_non_amc_read'
  ) THEN
    CREATE POLICY "worker_non_amc_read"
      ON public.non_amc_visits
      FOR SELECT
      TO authenticated
      USING (assigned_worker_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'non_amc_visits' AND policyname = 'worker_non_amc_upd'
  ) THEN
    CREATE POLICY "worker_non_amc_upd"
      ON public.non_amc_visits
      FOR UPDATE
      TO authenticated
      USING (assigned_worker_id = auth.uid())
      WITH CHECK (assigned_worker_id = auth.uid());
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. Independent `public.non_amc_visit_reports` Table (Same Check Sheet JSONB)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.non_amc_visit_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  non_amc_visit_id uuid NOT NULL UNIQUE REFERENCES public.non_amc_visits(id) ON DELETE CASCADE,
  fsr_no text NOT NULL UNIQUE DEFAULT public.next_non_amc_fsr_no(),
  worker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  remarks text,
  activities jsonb NOT NULL DEFAULT '{}'::jsonb,
  photo_paths text[] NOT NULL DEFAULT '{}'::text[],
  customer_ack_name text,
  customer_signature_path text,
  submitted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS non_amc_visit_reports_visit_idx ON public.non_amc_visit_reports (non_amc_visit_id);
CREATE INDEX IF NOT EXISTS non_amc_visit_reports_worker_idx ON public.non_amc_visit_reports (worker_id);

ALTER TABLE public.non_amc_visit_reports ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'non_amc_visit_reports' AND policyname = 'admin_all'
  ) THEN
    CREATE POLICY "admin_all"
      ON public.non_amc_visit_reports
      FOR ALL
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'non_amc_visit_reports' AND policyname = 'worker_non_amc_reports_read'
  ) THEN
    CREATE POLICY "worker_non_amc_reports_read"
      ON public.non_amc_visit_reports
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.non_amc_visits nav
          WHERE nav.id = non_amc_visit_reports.non_amc_visit_id
            AND nav.assigned_worker_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'non_amc_visit_reports' AND policyname = 'worker_non_amc_reports_ins'
  ) THEN
    CREATE POLICY "worker_non_amc_reports_ins"
      ON public.non_amc_visit_reports
      FOR INSERT
      TO authenticated
      WITH CHECK (
        worker_id = auth.uid()
        AND EXISTS (
          SELECT 1
          FROM public.non_amc_visits nav
          WHERE nav.id = non_amc_visit_reports.non_amc_visit_id
            AND nav.assigned_worker_id = auth.uid()
            AND nav.status NOT IN ('completed', 'cancelled')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'non_amc_visit_reports' AND policyname = 'worker_non_amc_reports_upd'
  ) THEN
    CREATE POLICY "worker_non_amc_reports_upd"
      ON public.non_amc_visit_reports
      FOR UPDATE
      TO authenticated
      USING (
        worker_id = auth.uid()
        AND EXISTS (
          SELECT 1
          FROM public.non_amc_visits nav
          WHERE nav.id = non_amc_visit_reports.non_amc_visit_id
            AND nav.assigned_worker_id = auth.uid()
            AND nav.status NOT IN ('completed', 'cancelled')
        )
      )
      WITH CHECK (
        worker_id = auth.uid()
        AND EXISTS (
          SELECT 1
          FROM public.non_amc_visits nav
          WHERE nav.id = non_amc_visit_reports.non_amc_visit_id
            AND nav.assigned_worker_id = auth.uid()
            AND nav.status NOT IN ('completed', 'cancelled')
        )
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. Scoped Worker Read Access on `customers` & `generators` for Assigned Non-AMC Visits
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'customers' AND policyname = 'worker_non_amc_customers'
  ) THEN
    CREATE POLICY "worker_non_amc_customers"
      ON public.customers
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.non_amc_visits nav
          WHERE nav.customer_id = customers.id
            AND nav.assigned_worker_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'generators' AND policyname = 'worker_non_amc_generators'
  ) THEN
    CREATE POLICY "worker_non_amc_generators"
      ON public.generators
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1
          FROM public.non_amc_visits nav
          WHERE nav.generator_id = generators.id
            AND nav.assigned_worker_id = auth.uid()
        )
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 5. Safe Worker -> Admin FSR Submission Notification RPC (Deduplicated)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notify_admins_non_amc_fsr(p_non_amc_visit_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_visit public.non_amc_visits%rowtype;
  v_customer_name text;
  v_fsr_no text;
  v_link text;
  v_inserted integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;

  select *
  into v_visit
  from public.non_amc_visits
  where id = p_non_amc_visit_id;

  if not found then
    raise exception 'Non-AMC visit not found.';
  end if;

  if not public.is_admin() and v_visit.assigned_worker_id is distinct from auth.uid() then
    raise exception 'Not authorized to notify for this Non-AMC visit.';
  end if;

  select name into v_customer_name from public.customers where id = v_visit.customer_id;
  select fsr_no into v_fsr_no from public.non_amc_visit_reports where non_amc_visit_id = v_visit.id;

  v_link := '/admin/non-amc-visits/' || v_visit.id::text;

  insert into public.notifications (user_id, type, title, body, link)
  select
    p.id,
    'non_amc_fsr_submitted',
    'Non-AMC FSR Ready for Review: ' || coalesce(v_fsr_no, v_visit.visit_code),
    coalesce(v_customer_name, 'Customer') || ' (' || v_visit.visit_code || ') — Check sheet submitted and ready for Admin review.',
    v_link
  from public.profiles p
  where p.role = 'admin'
    and p.is_active = true
    and not exists (
      select 1
      from public.notifications n
      where n.user_id = p.id
        and n.type = 'non_amc_fsr_submitted'
        and n.link = v_link
    );

  get diagnostics v_inserted = row_count;
  return v_inserted;
end $function$;

REVOKE EXECUTE ON FUNCTION public.notify_admins_non_amc_fsr(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_admins_non_amc_fsr(uuid) TO authenticated;
