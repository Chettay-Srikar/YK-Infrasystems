-- Migration: Make customers.phone and customers.contact_person optional (nullable)
--
-- Purpose:
--   Resolves: null value in column "phone" of relation "customers" violates not-null constraint
--   Allows customers to be created and edited without providing Contact Person or Phone Number.
--
-- Safety:
--   - Non-destructive: preserves all existing customer rows and foreign-key relationships
--     (generators, quotations, amc_contracts, repair_invoices, payments).
--   - Idempotent: DROP NOT NULL is a safe no-op if a column is already nullable.
--   - Existing UNIQUE constraints on (name, phone) continue enforcing uniqueness for non-null
--     phone numbers while permitting multiple NULL phone values per PostgreSQL standard behavior.
--
-- Target Supabase Projects:
--   1. Staging: YK-Infra-AMC-staging (https://bxznxfdfaqzjjnrpisio.supabase.co)
--   2. Production: Apply ONLY after Staging verification and explicit authorization.

ALTER TABLE public.customers
  ALTER COLUMN phone DROP NOT NULL,
  ALTER COLUMN contact_person DROP NOT NULL;
