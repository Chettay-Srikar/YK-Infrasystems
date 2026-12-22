-- Staging-only data fix: replace email stored in profiles.full_name with display name 'Rafi'
-- Preserves auth.users email, password, user ID, role, and all visit relationships.

UPDATE public.profiles
SET full_name = 'Rafi'
WHERE full_name = 'mohammadrafi.rs5672@gmail.com'
  AND role = 'worker';
