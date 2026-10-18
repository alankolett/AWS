-- Migration: 20261018000002_separate_attendee_users_table.sql
-- Description: Create dedicated attendee_users table completely separated from profiles (team & admin table)

-- 1. Create dedicated Attendee Users Table
CREATE TABLE IF NOT EXISTS public.attendee_users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    college TEXT NOT NULL DEFAULT 'Symbiosis Skills and Professional University',
    prn TEXT,
    is_sspu BOOLEAN DEFAULT true,
    branch TEXT,
    year TEXT,
    builder_id TEXT UNIQUE NOT NULL,
    avatar_url TEXT,
    qr_signature TEXT,
    profile_completed BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Indexes for fast query performance
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendee_users_builder_id ON public.attendee_users(builder_id);
CREATE INDEX IF NOT EXISTS idx_attendee_users_prn ON public.attendee_users(prn);
CREATE INDEX IF NOT EXISTS idx_attendee_users_email ON public.attendee_users(email);

-- 3. Public view alias for `users`
CREATE OR REPLACE VIEW public.users AS
SELECT * FROM public.attendee_users;

-- 4. Enable RLS
ALTER TABLE public.attendee_users ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies
DROP POLICY IF EXISTS "Public can view attendee profiles" ON public.attendee_users;
CREATE POLICY "Public can view attendee profiles" ON public.attendee_users
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Attendees can view own profile" ON public.attendee_users;
CREATE POLICY "Attendees can view own profile" ON public.attendee_users
    FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Attendees can update own profile" ON public.attendee_users;
CREATE POLICY "Attendees can update own profile" ON public.attendee_users
    FOR UPDATE USING (auth.uid() = id);

DROP POLICY IF EXISTS "Admins can manage attendee_users" ON public.attendee_users;
CREATE POLICY "Admins can manage attendee_users" ON public.attendee_users
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role::text IN ('admin', 'member')
        )
    );

-- 6. Update handle_new_user trigger so it never inserts attendees into profiles
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  -- Only insert into profiles if explicitly designated as team/admin
  IF (new.raw_user_meta_data->>'account_type' = 'team' OR new.raw_user_meta_data->>'is_team' = 'true') THEN
    INSERT INTO public.profiles (id, email, role)
    VALUES (new.id, new.email, COALESCE((new.raw_user_meta_data->>'role')::user_role, 'member'::user_role))
    ON CONFLICT (id) DO NOTHING;
  END IF;
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. Clean up any student rows that were accidentally inserted into profiles
DELETE FROM public.profiles WHERE role::text = 'student';

-- 8. Ensure event_attendance table exists and foreign key references auth.users
CREATE TABLE IF NOT EXISTS public.event_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    prn TEXT NOT NULL,
    builder_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    college TEXT,
    branch TEXT,
    year TEXT,
    scanned_by UUID REFERENCES public.profiles(id),
    scanned_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_event_user UNIQUE (event_id, user_id),
    CONSTRAINT uq_event_prn UNIQUE (event_id, prn)
);

ALTER TABLE public.event_attendance DROP CONSTRAINT IF EXISTS event_attendance_user_id_fkey;
ALTER TABLE public.event_attendance ADD CONSTRAINT event_attendance_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.event_attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own attendance" ON public.event_attendance;
CREATE POLICY "Users can view own attendance" ON public.event_attendance
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins and Members can view all attendance" ON public.event_attendance;
CREATE POLICY "Admins and Members can view all attendance" ON public.event_attendance
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role::text IN ('admin', 'member')
        )
    );

DROP POLICY IF EXISTS "Admins and Members can record attendance" ON public.event_attendance;
CREATE POLICY "Admins and Members can record attendance" ON public.event_attendance
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role::text IN ('admin', 'member')
        )
    );

DROP POLICY IF EXISTS "Admins have full control over attendance" ON public.event_attendance;
CREATE POLICY "Admins have full control over attendance" ON public.event_attendance
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role::text = 'admin'
        )
    );
