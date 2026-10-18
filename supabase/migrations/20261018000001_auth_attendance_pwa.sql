-- Migration: 20261018000001_auth_attendance_pwa.sql
-- Description: Extend profiles with academic fields and create event_attendance table with deduplication

-- 1. Extend profiles table
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS college TEXT DEFAULT 'Symbiosis Skills and Professional University',
ADD COLUMN IF NOT EXISTS prn TEXT,
ADD COLUMN IF NOT EXISTS is_sspu BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS qr_signature TEXT,
ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN DEFAULT false;

-- Create indexes for fast lookup and uniqueness enforcement
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_builder_id ON public.profiles(builder_id) WHERE builder_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_prn ON public.profiles(prn) WHERE prn IS NOT NULL;

-- 2. Create Event Attendance Table
CREATE TABLE IF NOT EXISTS public.event_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id TEXT NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    prn TEXT NOT NULL,
    builder_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    college TEXT,
    branch TEXT,
    year TEXT,
    scanned_by UUID REFERENCES public.profiles(id),
    scanned_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    -- Strict deduplication constraints: a student can only be recorded once per event
    CONSTRAINT uq_event_user UNIQUE (event_id, user_id),
    CONSTRAINT uq_event_prn UNIQUE (event_id, prn)
);

-- Enable Row Level Security
ALTER TABLE public.event_attendance ENABLE ROW LEVEL SECURITY;

-- Policy: Authenticated users can view their own event attendance records
DROP POLICY IF EXISTS "Users can view own attendance" ON public.event_attendance;
CREATE POLICY "Users can view own attendance" ON public.event_attendance
    FOR SELECT USING (auth.uid() = user_id);

-- Policy: Admins and team members can view all attendance
DROP POLICY IF EXISTS "Admins and Members can view all attendance" ON public.event_attendance;
CREATE POLICY "Admins and Members can view all attendance" ON public.event_attendance
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('admin'::public.user_role, 'member'::public.user_role)
        )
    );

-- Policy: Admins and team members can record attendance scans
DROP POLICY IF EXISTS "Admins and Members can record attendance" ON public.event_attendance;
CREATE POLICY "Admins and Members can record attendance" ON public.event_attendance
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('admin'::public.user_role, 'member'::public.user_role)
        )
    );

-- Policy: Admins have full access to manage attendance
DROP POLICY IF EXISTS "Admins have full control over attendance" ON public.event_attendance;
CREATE POLICY "Admins have full control over attendance" ON public.event_attendance
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role = 'admin'::public.user_role
        )
    );
