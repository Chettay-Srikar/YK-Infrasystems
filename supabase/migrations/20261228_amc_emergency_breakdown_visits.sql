-- ==============================================================================
-- Migration: AMC Emergency Breakdown Visits & Breakdown FSR Support
-- ==============================================================================
--
-- Target: YK-Infra-AMC-staging (bxznxfdfaqzjjnrpisio) FIRST.
-- Do NOT apply to Production without explicit approval.
--
-- Purpose:
--   - Safely extends `public.non_amc_visits` with a nullable `contract_id`
--     referencing `public.amc_contracts(id)` so AMC Emergency Breakdown Visits
--     reuse the existing urgent visit, worker RLS, report submission, admin
--     review, and completion workflow WITHOUT creating a duplicate table or
--     modifying regular AMC preventive visit schedules (`public.visits`).
--   - Adds concurrency-safe, non-reusable database sequence numbering:
--       * AMC Breakdown Visits (`contract_id IS NOT NULL`): BD-AMC-001, BD-AMC-002, ...
--       * Non-AMC Visits (`contract_id IS NULL`): NAMC-001/26-27 (unchanged)
--   - Enforces relationship integrity between `contract_id`, `customer_id`, and
--     `generator_id` via trigger.
--   - Keeps `complaint_description` nullable/optional.
--   - Prevents workers from modifying `contract_id` via worker update guard.

ALTER TABLE public.non_amc_visits
  ADD COLUMN IF NOT EXISTS contract_id uuid NULL REFERENCES public.amc_contracts(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS non_amc_visits_contract_idx
  ON public.non_amc_visits (contract_id);

ALTER TABLE public.non_amc_visits
  ALTER COLUMN complaint_description DROP NOT NULL;

ALTER TABLE public.non_amc_visits
  DROP CONSTRAINT IF EXISTS non_amc_visits_complaint_not_blank;

-- Dedicated sequence for concurrency-safe AMC Emergency Breakdown numbering
CREATE SEQUENCE IF NOT EXISTS public.amc_breakdown_visit_seq
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

GRANT USAGE, SELECT ON SEQUENCE public.amc_breakdown_visit_seq TO authenticated;

CREATE OR REPLACE FUNCTION public.next_amc_breakdown_visit_code()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return 'BD-AMC-' || lpad(nextval('public.amc_breakdown_visit_seq'::regclass)::text, 3, '0');
end $function$;

REVOKE EXECUTE ON FUNCTION public.next_amc_breakdown_visit_code() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_amc_breakdown_visit_code() TO authenticated;

-- Assign BD-AMC-XXX atomically when contract_id IS NOT NULL; preserve NAMC-XXX/FY otherwise.
-- Also enforce customer_id and generator_id integrity against amc_contracts.
CREATE OR REPLACE FUNCTION public.trg_set_non_amc_visit_code()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_contract public.amc_contracts%rowtype;
begin
  if new.contract_id is not null then
    select * into v_contract from public.amc_contracts where id = new.contract_id;
    if not found then
      raise exception 'Selected AMC contract does not exist.';
    end if;
    if v_contract.customer_id is distinct from new.customer_id then
      raise exception 'Selected AMC contract does not belong to the selected customer.';
    end if;
    if new.generator_id is null then
      new.generator_id := v_contract.generator_id;
    elsif v_contract.generator_id is distinct from new.generator_id then
      raise exception 'Selected generator does not match the selected AMC contract.';
    end if;

    if tg_op = 'INSERT' then
      -- Always generate BD-AMC-XXX in the database so concurrent inserts cannot collide.
      new.visit_code := public.next_amc_breakdown_visit_code();
    end if;
  else
    if new.visit_code is null or btrim(new.visit_code) = '' then
      new.visit_code := public.next_non_amc_visit_code();
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

-- Protect contract_id from worker modification while keeping existing guardrails intact
CREATE OR REPLACE FUNCTION public.guard_non_amc_visit_worker_updates()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
begin
  if private.is_admin() then
    new.updated_at := now();
    return new;
  end if;

  if auth.uid() is null or old.assigned_worker_id is distinct from auth.uid() then
    raise exception 'Not authorized to update this visit' using errcode = '42501';
  end if;

  if new.assigned_worker_id is distinct from old.assigned_worker_id
     or new.customer_id is distinct from old.customer_id
     or new.contract_id is distinct from old.contract_id
     or new.generator_id is distinct from old.generator_id
     or new.priority is distinct from old.priority
     or new.scheduled_date is distinct from old.scheduled_date
     or new.scheduled_time is distinct from old.scheduled_time
     or new.complaint_description is distinct from old.complaint_description
     or new.site_address is distinct from old.site_address
     or new.quotation_id is distinct from old.quotation_id
     or new.invoice_id is distinct from old.invoice_id then
    raise exception 'Workers cannot modify visit assignment or scheduling details' using errcode = '42501';
  end if;

  if new.status not in ('in_progress','report_submitted')
     or old.status in ('completed','cancelled','report_submitted','under_admin_review') then
    raise exception 'Workers may only start a visit or submit its report' using errcode = '42501';
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

-- Update notification RPC so AMC Breakdown FSR submissions are clearly labeled for Admins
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
  v_title text;
  v_body text;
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
    raise exception 'Visit not found.';
  end if;

  if not public.is_admin() and v_visit.assigned_worker_id is distinct from auth.uid() then
    raise exception 'Not authorized to notify for this visit.';
  end if;

  select name into v_customer_name from public.customers where id = v_visit.customer_id;
  select fsr_no into v_fsr_no from public.non_amc_visit_reports where non_amc_visit_id = v_visit.id;

  v_link := '/admin/non-amc-visits/' || v_visit.id::text;

  if v_visit.contract_id is not null then
    v_title := 'AMC Breakdown FSR Ready for Review: ' || coalesce(v_fsr_no, v_visit.visit_code);
    v_body := coalesce(v_customer_name, 'Customer') || ' (' || v_visit.visit_code || ') — Breakdown FSR submitted and ready for Admin review.';
  else
    v_title := 'Non-AMC FSR Ready for Review: ' || coalesce(v_fsr_no, v_visit.visit_code);
    v_body := coalesce(v_customer_name, 'Customer') || ' (' || v_visit.visit_code || ') — Check sheet submitted and ready for Admin review.';
  end if;

  insert into public.notifications (user_id, type, title, body, link)
  select
    p.id,
    'non_amc_fsr_submitted',
    v_title,
    v_body,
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
