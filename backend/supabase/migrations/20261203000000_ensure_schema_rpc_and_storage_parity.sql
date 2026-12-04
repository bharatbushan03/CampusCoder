-- Idempotent Schema, RPC, Security Trigger, and Storage Bucket Parity Migration
-- Ensures both Local PostgreSQL and Cloud Supabase have identical tables, columns, RPCs, triggers, and storage buckets.

-- 1. Ensure missing columns on public.announcements and public.events
ALTER TABLE public.announcements
    ADD COLUMN IF NOT EXISTS publish_date timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now());

ALTER TABLE public.events
    ADD COLUMN IF NOT EXISTS meeting_link_sent_at timestamp with time zone,
    ADD COLUMN IF NOT EXISTS summary text,
    ADD COLUMN IF NOT EXISTS recording_url text,
    ADD COLUMN IF NOT EXISTS capacity integer;

-- 2. Ensure public.rate_limits table & RLS
CREATE TABLE IF NOT EXISTS public.rate_limits (
    key text PRIMARY KEY,
    last_attempt timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow admins to manage rate limits" ON public.rate_limits;
CREATE POLICY "Allow admins to manage rate limits"
    ON public.rate_limits FOR ALL
    USING (public.is_admin_or_organizer());

-- 3. Ensure public.role_audit_logs table & RLS
CREATE TABLE IF NOT EXISTS public.role_audit_logs (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    target_user_id uuid NOT NULL,
    changed_by_user_id uuid NOT NULL,
    old_role text NOT NULL,
    new_role text NOT NULL,
    reason text NOT NULL,
    changed_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.role_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read role audit logs" ON public.role_audit_logs;
CREATE POLICY "Admins can read role audit logs"
    ON public.role_audit_logs FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
              AND profiles.role = 'admin'
        )
    );

-- 4. Ensure atomic RPC functions exist
CREATE OR REPLACE FUNCTION public.increment_project_stars(target_project_id uuid)
RETURNS integer AS $$
DECLARE
    new_stars integer;
BEGIN
    UPDATE public.showcase_projects
    SET stars = coalesce(stars, 0) + 1,
        updated_at = timezone('utc'::text, now())
    WHERE id = target_project_id
    RETURNING stars INTO new_stars;

    RETURN new_stars;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.register_student_atomic(
    p_event_id uuid,
    p_full_name text,
    p_email text,
    p_phone text,
    p_college text,
    p_branch text,
    p_year text,
    p_coding_level text,
    p_preferred_language text,
    p_reason_to_join text
)
RETURNS uuid AS $$
DECLARE
    v_event RECORD;
    v_current_count INTEGER;
    v_registration_id UUID;
    v_clean_email TEXT;
BEGIN
    v_clean_email := LOWER(TRIM(p_email));

    SELECT id, status, date, registration_deadline, capacity
    INTO v_event
    FROM public.events
    WHERE id = p_event_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'EVENT_NOT_FOUND';
    END IF;

    IF v_event.status != 'published' THEN
        RAISE EXCEPTION 'EVENT_CLOSED';
    END IF;

    IF v_event.registration_deadline IS NOT NULL AND v_event.registration_deadline < now() THEN
        RAISE EXCEPTION 'EVENT_CLOSED';
    END IF;

    IF v_event.date < CURRENT_DATE THEN
        RAISE EXCEPTION 'EVENT_CLOSED';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.registrations
        WHERE event_id = p_event_id AND LOWER(email) = v_clean_email
    ) THEN
        RAISE EXCEPTION 'DUPLICATE_REGISTRATION';
    END IF;

    IF v_event.capacity IS NOT NULL THEN
        SELECT COUNT(*) INTO v_current_count
        FROM public.registrations
        WHERE event_id = p_event_id;

        IF v_current_count >= v_event.capacity THEN
            RAISE EXCEPTION 'CAPACITY_EXCEEDED';
        END IF;
    END IF;

    INSERT INTO public.registrations (
        event_id,
        full_name,
        email,
        phone,
        college,
        branch,
        year,
        coding_level,
        preferred_language,
        reason_to_join,
        registered_at,
        attendance_status
    ) VALUES (
        p_event_id,
        p_full_name,
        v_clean_email,
        p_phone,
        p_college,
        p_branch,
        p_year,
        p_coding_level,
        p_preferred_language,
        p_reason_to_join,
        timezone('utc'::text, now()),
        'registered'
    ) RETURNING id INTO v_registration_id;

    RETURN v_registration_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Ensure role tamper-protection trigger exists on public.profiles
CREATE OR REPLACE FUNCTION public.prevent_profile_role_modification()
RETURNS trigger AS $$
DECLARE
    caller_role TEXT;
    is_service_role BOOLEAN;
BEGIN
    is_service_role := (current_setting('request.jwt.claims', true)::jsonb->>'role') = 'service_role';

    IF is_service_role THEN
        RETURN new;
    END IF;

    IF (OLD.role IS DISTINCT FROM NEW.role) THEN
        SELECT role INTO caller_role FROM public.profiles WHERE id = auth.uid();
        IF caller_role IS DISTINCT FROM 'admin' AND auth.uid() IS NOT NULL THEN
            RAISE EXCEPTION 'Access Denied: You lack permissions to modify user roles.';
        END IF;
    END IF;

    IF (OLD.id IS DISTINCT FROM NEW.id) THEN
        RAISE EXCEPTION 'Access Denied: Profile ID is immutable.';
    END IF;

    RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS tr_prevent_profile_role_modification ON public.profiles;
CREATE TRIGGER tr_prevent_profile_role_modification
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_role_modification();

-- 6. Ensure Storage Buckets & Public Read Policies
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    ('banners', 'banners', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif']),
    ('community-banners', 'community-banners', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp']),
    ('avatars', 'avatars', true, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']),
    ('event-photos', 'event-photos', true, 10485760, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']),
    ('event-videos', 'event-videos', true, 52428800, ARRAY['video/mp4', 'video/webm', 'video/quicktime']),
    ('event-zips', 'event-zips', true, 52428800, ARRAY['application/zip', 'application/x-zip-compressed']),
    ('documents', 'documents', true, 52428800, ARRAY['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/msword', 'application/vnd.ms-powerpoint', 'text/plain', 'application/zip', 'application/x-zip-compressed', 'image/png', 'image/jpeg', 'image/webp']),
    ('hackathon-submissions', 'hackathon-submissions', true, 52428800, ARRAY['application/pdf', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-powerpoint', 'application/zip', 'application/x-zip-compressed']),
    ('participant-certificates', 'participant-certificates', false, 10485760, ARRAY['image/png', 'image/jpeg', 'image/svg+xml'])
ON CONFLICT (id) DO UPDATE
SET
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

DROP POLICY IF EXISTS "Public can read public campuscoder buckets" ON storage.objects;
CREATE POLICY "Public can read public campuscoder buckets"
    ON storage.objects FOR SELECT
    USING (
        bucket_id IN (
            'banners',
            'community-banners',
            'avatars',
            'event-photos',
            'event-videos',
            'event-zips',
            'documents',
            'hackathon-submissions'
        )
    );
