-- ==============================================================================
-- Migration: Table privileges for `public.push_subscriptions`
-- ==============================================================================
--
-- Root cause fix: `public.push_subscriptions` was created without table-level
-- GRANTs for the `authenticated` and `service_role` roles. RLS policies alone do
-- not grant access, so:
--   - The browser could not SELECT its own subscription (device always showed
--     "Off on this device" / "Enable" after reload).
--   - Disable / sign-out cleanup DELETE requests were rejected.
--   - The `send-push-notification` Edge Function (service_role) could not read
--     subscriptions to deliver pushes.
--
-- Per-user isolation is still enforced by the existing RLS policies
-- (`user_id = auth.uid()`). `anon` keeps no access.
--
-- Applied to Staging (YK-Infra-AMC-staging). Apply to Production only after approval.

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO service_role;
REVOKE ALL ON TABLE public.push_subscriptions FROM anon;
