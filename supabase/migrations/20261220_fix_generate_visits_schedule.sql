-- Migration: Fix AMC Scheduled Visits Generation Logic (`public.generate_visits`)
--
-- Objective:
--   Distribute scheduled maintenance visits evenly across the entire AMC contract duration
--   based on the contract start_date, end_date, and visits_count.
--
-- Examples (Start Date: 01/08/2026, End Date: 31/07/2027 — 12 Months):
--   - 6 visits  -> every 2 months: 01/08/2026, 01/10/2026, 01/12/2026, 01/02/2027, 01/04/2027, 01/06/2027
--   - 4 visits  -> every 3 months: 01/08/2026, 01/11/2026, 01/02/2027, 01/05/2027
--   - 3 visits  -> every 4 months: 01/08/2026, 01/12/2026, 01/04/2027
--   - 12 visits -> every 1 month:  01/08/2026, 01/09/2026, ..., 01/07/2027
--   - Non-divisible counts (e.g. 5 visits in 12 months) -> evenly spaced by days across the contract period.
--
-- Preserves:
--   - Admin-only authorization check (`is_admin()`).
--   - Duplicate generation prevention (never regenerates if visits already exist for the contract).
--   - Existing `default_worker_id` assignment and initial visit status (`assigned` vs `scheduled`).
--   - All existing contracts, visits, visit reports, and tables untouched.
--
-- Target Supabase Projects:
--   1. Staging: YK-Infra-AMC-staging (https://bxznxfdfaqzjjnrpisio.supabase.co) — APPLY FIRST
--   2. Production: AMC-SYSTEM — Apply after Staging verification.

CREATE OR REPLACE FUNCTION public.generate_visits(p_contract uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_contract       public.amc_contracts%rowtype;
  v_visits_count   integer;
  v_inclusive_days integer;
  v_approx_months  integer;
  v_expected_end   date;
  v_use_months     boolean := false;
  v_step_months    integer := 0;
  v_offset_days    integer;
  v_sched_date     date;
  v_initial_status public.visit_status;
  v_i              integer;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Admin only';
  end if;

  select *
  into v_contract
  from public.amc_contracts
  where id = p_contract;

  if not found then
    raise exception 'Contract not found';
  end if;

  -- Prevent duplicate visit generation for contracts that already have visits
  if exists (
    select 1
    from public.visits
    where contract_id = p_contract
  ) then
    raise exception 'Visits already generated for this contract';
  end if;

  v_visits_count := coalesce(v_contract.visits_count, 0);
  if v_visits_count <= 0 then
    raise exception 'Contract visits_count must be greater than 0';
  end if;

  if v_contract.end_date <= v_contract.start_date then
    raise exception 'Contract end_date must be after start_date';
  end if;

  -- Inclusive contract duration in days (e.g. 2026-08-01..2027-07-31 = 365 days = 12 months)
  v_inclusive_days := (v_contract.end_date - v_contract.start_date) + 1;
  v_approx_months := round(v_inclusive_days::numeric / 30.4375)::integer;

  -- Use clean calendar-month stepping whenever the contract duration is a whole number of months
  -- evenly divisible by visits_count (e.g. 12m/6v = 2m, 12m/4v = 3m, 12m/3v = 4m, 12m/12v = 1m).
  if v_approx_months > 0 and (v_approx_months % v_visits_count = 0) then
    v_expected_end := (v_contract.start_date + make_interval(months => v_approx_months))::date;
    if abs(v_expected_end - (v_contract.end_date + 1)) <= 2
       or abs(v_expected_end - v_contract.end_date) <= 2 then
      v_use_months := true;
      v_step_months := v_approx_months / v_visits_count;
    end if;
  end if;

  v_initial_status := case
    when v_contract.default_worker_id is not null then 'assigned'::public.visit_status
    else 'scheduled'::public.visit_status
  end;

  for v_i in 0 .. (v_visits_count - 1) loop
    if v_i = 0 then
      v_sched_date := v_contract.start_date;
    elsif v_use_months then
      v_sched_date := least(
        (v_contract.start_date + make_interval(months => v_i * v_step_months))::date,
        v_contract.end_date
      );
    else
      v_offset_days := floor((v_i::numeric * v_inclusive_days::numeric) / v_visits_count::numeric)::integer;
      v_sched_date := least(v_contract.start_date + v_offset_days, v_contract.end_date);
    end if;

    insert into public.visits (
      contract_id,
      visit_no,
      scheduled_date,
      worker_id,
      status
    ) values (
      v_contract.id,
      v_i + 1,
      v_sched_date,
      v_contract.default_worker_id,
      v_initial_status
    );
  end loop;

  return v_visits_count;
end $function$;

GRANT EXECUTE ON FUNCTION public.generate_visits(uuid) TO authenticated;
