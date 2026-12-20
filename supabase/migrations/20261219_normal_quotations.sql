-- Migration: Support AMC & Normal Quotations in the existing `public.quotations` module
--
-- Minimal, safe, non-destructive schema changes:
--   1. Adds explicit `quotation_type` column ('amc' | 'normal'), defaulting existing rows to 'amc'.
--   2. Makes `generator_id` nullable so Normal Quotations (spare parts, materials, general services)
--      do not require a generator record.
--   3. Adds a dedicated atomic counter `public.normal_quotation_counters` and `SECURITY DEFINER`
--      function `public.next_normal_quotation_no()` generating `YK/QTN-001-26/27` (separate from
--      AMC `YK/AMC-...` and Repair Invoice `001/26-27` series).
--
-- Does NOT alter `quotation_counters`, `next_quotation_no()`, `amc_contracts`, `repair_invoices`,
-- `customers`, `payments`, or `materials`.
--
-- Target Supabase Projects:
--   1. Staging: YK-Infra-AMC-staging (https://bxznxfdfaqzjjnrpisio.supabase.co)
--   2. Production: Apply ONLY after Staging verification and explicit approval.

ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS quotation_type text NOT NULL DEFAULT 'amc';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'quotations_quotation_type_check'
      AND conrelid = 'public.quotations'::regclass
  ) THEN
    ALTER TABLE public.quotations
      ADD CONSTRAINT quotations_quotation_type_check
      CHECK (quotation_type IN ('amc', 'normal'));
  END IF;
END $$;

ALTER TABLE public.quotations
  ALTER COLUMN generator_id DROP NOT NULL;

-- Backfill any existing Normal Quotations created via snapshot before this column existed
UPDATE public.quotations
SET quotation_type = 'normal'
WHERE snapshot->>'quotation_type' = 'normal'
  AND quotation_type <> 'normal';

CREATE TABLE IF NOT EXISTS public.normal_quotation_counters (
  fy text PRIMARY KEY,
  last_no integer NOT NULL DEFAULT 0
);

ALTER TABLE public.normal_quotation_counters ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.next_normal_quotation_no()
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
  v_fy := lpad((y % 100)::text, 2, '0') || '/' || lpad(((y + 1) % 100)::text, 2, '0');
  insert into normal_quotation_counters(fy, last_no) values (v_fy, 1)
    on conflict (fy) do update set last_no = normal_quotation_counters.last_no + 1
    returning last_no into v_n;
  return 'YK/QTN-' || lpad(v_n::text, 3, '0') || '-' || v_fy;
end $function$;

GRANT EXECUTE ON FUNCTION public.next_normal_quotation_no() TO authenticated;

-- Sync counter with any existing YK/QTN-NNN-YY/YY records
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT
      substring(quotation_no FROM '^YK/QTN-[0-9]+-([0-9]{2}/[0-9]{2})$') AS fy,
      max(substring(quotation_no FROM '^YK/QTN-([0-9]+)-[0-9]{2}/[0-9]{2}$')::int) AS max_n
    FROM public.quotations
    WHERE quotation_no ~ '^YK/QTN-[0-9]+-[0-9]{2}/[0-9]{2}$'
    GROUP BY 1
  LOOP
    INSERT INTO public.normal_quotation_counters(fy, last_no)
    VALUES (r.fy, r.max_n)
    ON CONFLICT (fy) DO UPDATE
      SET last_no = GREATEST(public.normal_quotation_counters.last_no, EXCLUDED.last_no);
  END LOOP;
END $$;
