-- ==============================================================================
-- Migration: Automatic, Permanent, Non-Reusable Numeric Customer Codes
-- ==============================================================================
--
-- Target: YK-Infra-AMC-staging (bxznxfdfaqzjjnrpisio) FIRST.
-- Do NOT apply to Production without explicit approval.
--
-- Guarantees:
--   - Re-syncs `public.customer_seq` to the highest existing numeric customer_code (11 -> next is 12).
--   - Sets `public.customers.customer_code` default to `nextval('public.customer_seq')::text`.
--   - Enforces automatic assignment on INSERT and immutability on UPDATE via trigger.
--   - Deleted customer codes are never reused and remaining customers are never renumbered.
--   - Concurrent inserts are atomic and protected by the existing UNIQUE (customer_code) constraint.

SELECT setval(
  'public.customer_seq',
  GREATEST(
    COALESCE((SELECT MAX(customer_code::bigint) FROM public.customers WHERE customer_code ~ '^\d+$'), 0),
    1
  ),
  true
);

ALTER TABLE public.customers
  ALTER COLUMN customer_code SET DEFAULT nextval('public.customer_seq'::regclass)::text;

GRANT USAGE, SELECT ON SEQUENCE public.customer_seq TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_customer_code_auto_and_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'INSERT' then
    -- Always assign atomically from sequence so manual values cannot collide or reuse deleted codes.
    NEW.customer_code := nextval('public.customer_seq'::regclass)::text;
    return NEW;
  end if;

  if tg_op = 'UPDATE' then
    if NEW.customer_code is distinct from OLD.customer_code then
      raise exception 'Customer code is permanently assigned and cannot be modified.';
    end if;
    return NEW;
  end if;

  return NEW;
end $function$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_enforce_customer_code_auto_and_immutable'
      AND tgrelid = 'public.customers'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER trg_enforce_customer_code_auto_and_immutable
      BEFORE INSERT OR UPDATE ON public.customers
      FOR EACH ROW
      EXECUTE FUNCTION public.enforce_customer_code_auto_and_immutable();
  END IF;
END $$;
