-- ==============================================================================
-- Fix: Stop customer_code sequence from jumping by +2 on every INSERT
-- ==============================================================================
--
-- Root cause:
--   1. public.customers.customer_code had DEFAULT (nextval('customer_seq'))::text
--   2. trg_enforce_customer_code_auto_and_immutable (BEFORE INSERT) also called
--      NEW.customer_code := nextval('public.customer_seq'::regclass)::text
--   When inserting a row without customer_code, Postgres evaluated the DEFAULT
--   first (consuming 12, 14, ...), and the trigger immediately called nextval()
--   a second time (consuming 13, 15, ...).
--
-- Fix:
--   Drop the redundant column DEFAULT so ONLY the BEFORE INSERT trigger calls
--   nextval('public.customer_seq') — exactly once per inserted customer.
--   Existing rows and sequence values are preserved (no renumbering).

ALTER TABLE public.customers
  ALTER COLUMN customer_code DROP DEFAULT;
