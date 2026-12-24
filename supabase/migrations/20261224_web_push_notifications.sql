-- ==============================================================================
-- Migration: Web Push Notifications (`public.push_subscriptions`)
-- ==============================================================================
--
-- Target Supabase Projects:
--   1. Staging: YK-Infra-AMC-staging — apply and verify first.
--   2. Production: AMC-SYSTEM — apply ONLY after Staging verification & approval.
--
-- DO NOT EXECUTE AUTOMATICALLY. Run manually in Supabase SQL Editor.
--
-- Safety & Isolation Guarantees:
--   - Does NOT modify `public.notifications` or any existing business table.
--   - Stores per-device Web Push subscriptions strictly scoped to `auth.uid()`.
--   - Supports multiple devices per user (Android, iPhone, Windows, macOS).
--   - `upsert_push_subscription` atomically re-binds a shared browser endpoint to
--     the newly authenticated user so cross-user notification leakage cannot occur.

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  device_label text,
  is_active boolean NOT NULL DEFAULT true,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT push_subscriptions_endpoint_not_blank CHECK (length(btrim(endpoint)) > 0),
  CONSTRAINT push_subscriptions_p256dh_not_blank CHECK (length(btrim(p256dh)) > 0),
  CONSTRAINT push_subscriptions_auth_not_blank CHECK (length(btrim(auth)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_active
  ON public.push_subscriptions (user_id)
  WHERE is_active = true;

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'push_subscriptions'
      AND policyname = 'push_subscriptions_select_own'
  ) THEN
    CREATE POLICY "push_subscriptions_select_own"
      ON public.push_subscriptions
      FOR SELECT
      TO authenticated
      USING (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'push_subscriptions'
      AND policyname = 'push_subscriptions_insert_own'
  ) THEN
    CREATE POLICY "push_subscriptions_insert_own"
      ON public.push_subscriptions
      FOR INSERT
      TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'push_subscriptions'
      AND policyname = 'push_subscriptions_update_own'
  ) THEN
    CREATE POLICY "push_subscriptions_update_own"
      ON public.push_subscriptions
      FOR UPDATE
      TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'push_subscriptions'
      AND policyname = 'push_subscriptions_delete_own'
  ) THEN
    CREATE POLICY "push_subscriptions_delete_own"
      ON public.push_subscriptions
      FOR DELETE
      TO authenticated
      USING (user_id = auth.uid());
  END IF;
END $$;

-- Atomic upsert RPC: safely re-associates an existing browser endpoint with auth.uid()
-- if another user previously enabled push on the same shared browser/device.
CREATE OR REPLACE FUNCTION public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text DEFAULT NULL,
  p_device_label text DEFAULT NULL
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if p_endpoint is null or length(btrim(p_endpoint)) = 0 then
    raise exception 'Push subscription endpoint is required.';
  end if;

  if p_p256dh is null or length(btrim(p_p256dh)) = 0 then
    raise exception 'Push subscription p256dh key is required.';
  end if;

  if p_auth is null or length(btrim(p_auth)) = 0 then
    raise exception 'Push subscription auth key is required.';
  end if;

  insert into public.push_subscriptions (
    user_id,
    endpoint,
    p256dh,
    auth,
    user_agent,
    device_label,
    is_active,
    last_used_at,
    updated_at
  )
  values (
    v_user_id,
    btrim(p_endpoint),
    btrim(p_p256dh),
    btrim(p_auth),
    nullif(btrim(coalesce(p_user_agent, '')), ''),
    nullif(btrim(coalesce(p_device_label, '')), ''),
    true,
    now(),
    now()
  )
  on conflict (endpoint) do update
  set
    user_id = v_user_id,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = excluded.user_agent,
    device_label = excluded.device_label,
    is_active = true,
    last_used_at = now(),
    updated_at = now()
  returning id into v_id;

  return v_id;
end $function$;

REVOKE EXECUTE ON FUNCTION public.upsert_push_subscription(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_push_subscription(text, text, text, text, text) TO authenticated;
