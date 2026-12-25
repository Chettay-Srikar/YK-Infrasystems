-- ==============================================================================
-- Migration: Editable Scheduled Date for AMC Visits (Admin-Only & Preserved)
-- ==============================================================================
--
-- Target: YK-Infra-AMC-staging (bxznxfdfaqzjjnrpisio) FIRST.
-- Do NOT apply to Production without explicit approval.
--
-- Guarantees:
--   - Adds `scheduled_date_manual` boolean flag (default false) to `public.visits`.
--   - Exposes `scheduled_date_manual` in `public.v_visits` without changing existing columns or logic.
--   - Enforces admin-only edits to `scheduled_date` / `scheduled_date_manual` via BEFORE UPDATE trigger.
--   - Preserves existing `status`, `worker_id`, `pending_reason`, `started_at`, `completed_at`, and FSRs.

ALTER TABLE public.visits
  ADD COLUMN IF NOT EXISTS scheduled_date_manual boolean NOT NULL DEFAULT false;

CREATE OR REPLACE VIEW public.v_visits AS
SELECT
  id,
  contract_id,
  visit_no,
  scheduled_date,
  worker_id,
  status,
  pending_reason,
  rescheduled_from,
  started_at,
  completed_at,
  CASE
    WHEN status <> 'completed'::visit_status AND scheduled_date < today_ist() THEN 'overdue'::text
    ELSE status::text
  END AS effective_status,
  scheduled_date_manual
FROM public.visits v;

CREATE OR REPLACE FUNCTION public.protect_visit_scheduled_date_admin_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if (
    NEW.scheduled_date is distinct from OLD.scheduled_date
    or NEW.scheduled_date_manual is distinct from OLD.scheduled_date_manual
  ) then
    if auth.uid() is not null and not public.is_admin() then
      raise exception 'Only administrators can edit scheduled visit dates.';
    end if;
  end if;
  return NEW;
end $function$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_protect_visit_scheduled_date_admin_only'
      AND tgrelid = 'public.visits'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER trg_protect_visit_scheduled_date_admin_only
      BEFORE UPDATE ON public.visits
      FOR EACH ROW
      EXECUTE FUNCTION public.protect_visit_scheduled_date_admin_only();
  END IF;
END $$;
