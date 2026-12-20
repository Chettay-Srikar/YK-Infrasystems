-- Migration: Sequential Financial-Year Repair Invoice Numbering (001/26-27)
--
-- Format: NNN/YY-YY (April–March Indian Financial Year in Asia/Kolkata timezone)
--   e.g. 001/26-27, 002/26-27, ..., resetting to 001/27-28 on 1 April 2027.
--
-- Concurrency & Safety:
--   - Uses a dedicated `public.invoice_counters` table with atomic INSERT ... ON CONFLICT DO UPDATE
--     inside `SECURITY DEFINER` function `public.next_invoice_no()` (same pattern as `next_quotation_no()`).
--   - Does NOT modify `quotation_counters`, `next_quotation_no()`, or customer numbering.
--   - Preserves all existing approved invoice numbers and records.
--   - Backfills any existing NULL `invoice_no` rows chronologically.
--
-- Target Supabase Projects:
--   1. Staging: YK-Infra-AMC-staging (https://bxznxfdfaqzjjnrpisio.supabase.co)
--   2. Production: Apply ONLY after Staging verification and explicit approval.

CREATE TABLE IF NOT EXISTS public.invoice_counters (
  fy text PRIMARY KEY,
  last_no integer NOT NULL DEFAULT 0
);

ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.next_invoice_no()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d date := today_ist();
  y int;
  v_fy text;
  v_n int;
begin
  y := case when extract(month from d) >= 4 then extract(year from d)::int else extract(year from d)::int - 1 end;
  v_fy := lpad((y % 100)::text, 2, '0') || '-' || lpad(((y + 1) % 100)::text, 2, '0');
  insert into invoice_counters(fy, last_no) values (v_fy, 1)
    on conflict (fy) do update set last_no = invoice_counters.last_no + 1
    returning last_no into v_n;
  return lpad(v_n::text, 3, '0') || '/' || v_fy;
end $function$;

GRANT EXECUTE ON FUNCTION public.next_invoice_no() TO authenticated;

ALTER TABLE public.repair_invoices
  ALTER COLUMN invoice_no SET DEFAULT public.next_invoice_no();

-- Keep invoice_guard() consistent: assign sequential FY number on INSERT if NULL,
-- and preserve existing invoice_no on approval rather than overwriting with legacy INV-00001.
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
    if tg_op = 'INSERT' then
      new.invoice_no := coalesce(nullif(btrim(new.invoice_no), ''), public.next_invoice_no());
    elsif tg_op = 'UPDATE' and new.status = 'approved' then
      new.invoice_no  := coalesce(nullif(btrim(new.invoice_no), ''), public.next_invoice_no());
      new.approved_by := auth.uid();
      new.approved_at := now();
    end if;
    return new;
  end if;
  -- worker rules
  if new.status not in ('draft','submitted') then raise exception 'Workers cannot set status %', new.status; end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.invoice_no := public.next_invoice_no();
    new.approved_by := null;
    new.approved_at := null;
  else
    if old.created_by is distinct from auth.uid() or old.status not in ('draft','rejected') then
      raise exception 'This invoice is locked.';
    end if;
    new.created_by := old.created_by;
    new.invoice_no := old.invoice_no;
    new.approved_by := old.approved_by;
    new.approved_at := old.approved_at;
  end if;
  return new;
end $function$;

-- Sync counter with any existing NNN/YY-YY invoices already created for the current FY
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT
      split_part(invoice_no, '/', 2) AS fy,
      max(split_part(invoice_no, '/', 1)::int) AS max_n
    FROM public.repair_invoices
    WHERE invoice_no ~ '^[0-9]+/[0-9]{2}-[0-9]{2}$'
    GROUP BY 1
  LOOP
    INSERT INTO public.invoice_counters(fy, last_no)
    VALUES (r.fy, r.max_n)
    ON CONFLICT (fy) DO UPDATE
      SET last_no = GREATEST(public.invoice_counters.last_no, EXCLUDED.last_no);
  END LOOP;
END $$;

-- Backfill any existing draft/submitted invoices that still have NULL invoice_no
UPDATE public.repair_invoices
SET invoice_no = public.next_invoice_no()
WHERE invoice_no IS NULL;
