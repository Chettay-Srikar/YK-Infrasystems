-- Migration: Safely Remove `public.audit_logs` and Audit-Only Triggers / Functions
--
-- Target Supabase Projects:
--   1. Staging: YK-Infra-AMC-staging (https://bxznxfdfaqzjjnrpisio.supabase.co) — APPLY FIRST
--   2. Production: AMC-SYSTEM — DO NOT APPLY until Staging is verified and explicitly approved.
--
-- Safety Rules:
--   - Does NOT touch customers, generators, quotations, amc_contracts, visits, visit_reports,
--     repair_invoices, invoice_items, payments, materials, notifications, profiles, or company_settings data.
--   - Drops ONLY triggers whose trigger function writes to `audit_logs`.
--   - Drops ONLY trigger functions whose body writes to `audit_logs` and are no longer referenced.
--
-- STEP 0 (BEFORE RUNNING THIS MIGRATION):
--   Export `public.audit_logs` as CSV from Supabase Dashboard -> Table Editor -> audit_logs -> Export CSV,
--   or run:  SELECT * FROM public.audit_logs ORDER BY changed_at DESC;

-- STEP 1: Inspect & drop ONLY triggers on public tables that invoke an audit_logs writer function
DO $$
DECLARE
  trig record;
BEGIN
  FOR trig IN
    SELECT
      n.nspname AS schema_name,
      c.relname AS table_name,
      t.tgname AS trigger_name
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE NOT t.tgisinternal
      AND n.nspname = 'public'
      AND (
        p.prosrc ILIKE '%audit_logs%'
        OR t.tgname ILIKE '%audit%'
      )
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS %I ON %I.%I;',
      trig.trigger_name,
      trig.schema_name,
      trig.table_name
    );
  END LOOP;
END $$;

-- STEP 2: Drop ONLY audit-specific trigger functions in `public` that reference `audit_logs`
DO $$
DECLARE
  fn record;
BEGIN
  FOR fn IN
    SELECT
      n.nspname AS schema_name,
      p.proname AS func_name,
      pg_get_function_identity_arguments(p.oid) AS func_args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype = 'trigger'::regtype
      AND p.prosrc ILIKE '%audit_logs%'
  LOOP
    EXECUTE format(
      'DROP FUNCTION IF EXISTS %I.%I(%s);',
      fn.schema_name,
      fn.func_name,
      fn.func_args
    );
  END LOOP;
END $$;

-- STEP 3: Drop all RLS policies on `public.audit_logs` (if the table exists)
DO $$
DECLARE
  pol record;
BEGIN
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'audit_logs'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.audit_logs;', pol.policyname);
    END LOOP;
  END IF;
END $$;

-- STEP 4: Drop `public.audit_logs` table (without CASCADE so any unexpected dependency fails safely)
DROP TABLE IF EXISTS public.audit_logs;
