-- ==============================================================================
-- Migration: 20261018000003_decouple_attendee_users_auth.sql
-- Description: Completely separate normal attendees (attendee_users) from team & admin (profiles + auth.users)
-- ==============================================================================

-- 1. Add dedicated password_hash column to attendee_users for normal student authentication
ALTER TABLE public.attendee_users ADD COLUMN IF NOT EXISTS password_hash TEXT;

-- 2. Drop the foreign key constraint that tied attendee_users.id to auth.users.id
ALTER TABLE public.attendee_users DROP CONSTRAINT IF EXISTS attendee_users_id_fkey;

-- 3. Set default UUID generator for attendee_users
ALTER TABLE public.attendee_users ALTER COLUMN id SET DEFAULT gen_random_uuid();

-- 4. Drop the foreign key constraint on event_attendance tying user_id to auth.users.id
ALTER TABLE public.event_attendance DROP CONSTRAINT IF EXISTS event_attendance_user_id_fkey;

-- 5. Update RLS policies on attendee_users
DROP POLICY IF EXISTS "Attendees can view own profile" ON public.attendee_users;
DROP POLICY IF EXISTS "Attendees can update own profile" ON public.attendee_users;
DROP POLICY IF EXISTS "Public can view attendee profiles" ON public.attendee_users;

-- Allow reading attendee profiles (needed for public verify, certificates, etc.)
CREATE POLICY "Public can view attendee profiles" ON public.attendee_users
    FOR SELECT USING (true);

-- Allow service role full control
GRANT ALL ON public.attendee_users TO service_role;
GRANT ALL ON public.event_attendance TO service_role;
