-- Migration: 20261206_instructor_accounts_and_names.sql
-- Adds first-class Instructor account_type, GRADUATE (year_level = 5) academic option,
-- private legal names (first_name/last_name) on private_profiles, anti-spoofing
-- verification triggers, legal name update lock after approval, and updated
-- get_latest_verifications RPC.

-- 1. Add account_type to public.profiles
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'student';

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_account_type_check;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_account_type_check
    CHECK (account_type IN ('student', 'instructor'));

-- 2. Extend profiles.year_level constraint to BETWEEN 1 AND 5 (5 = GRADUATE)
DO $$
DECLARE
    v_constraint_name TEXT;
BEGIN
    FOR v_constraint_name IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'profiles'
          AND c.contype = 'c'
          AND EXISTS (
              SELECT 1
              FROM unnest(c.conkey) AS k(attnum)
              JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
              WHERE a.attname = 'year_level'
          )
    LOOP
        EXECUTE format(
            'ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I',
            v_constraint_name
        );
    END LOOP;
END $$;

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_year_level_check;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_year_level_check CHECK (year_level BETWEEN 1 AND 5);

-- 3. Add nullable private legal name columns to public.private_profiles
ALTER TABLE public.private_profiles
    ADD COLUMN IF NOT EXISTS first_name TEXT,
    ADD COLUMN IF NOT EXISTS last_name TEXT;

-- 4. Add requested_account_type to public.id_verifications
ALTER TABLE public.id_verifications
    ADD COLUMN IF NOT EXISTS requested_account_type TEXT NOT NULL DEFAULT 'student';

ALTER TABLE public.id_verifications
    DROP CONSTRAINT IF EXISTS id_verifications_requested_account_type_check;

ALTER TABLE public.id_verifications
    ADD CONSTRAINT id_verifications_requested_account_type_check
    CHECK (requested_account_type IN ('student', 'instructor'));

-- Neutralize default auto_reject_reason on platform_settings (preserve custom admin text)
ALTER TABLE public.platform_settings
    ALTER COLUMN auto_reject_reason
    SET DEFAULT 'New verifications are currently paused. Please try again later.';

UPDATE public.platform_settings
SET auto_reject_reason = 'New verifications are currently paused. Please try again later.'
WHERE id = 1
  AND auto_reject_reason = 'New student verifications are currently paused. Please try again later.';

-- 5. Update guard_profile_moderation_fields() to prevent non-admin account_type mutations
CREATE OR REPLACE FUNCTION public.guard_profile_moderation_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_caller_guild TEXT;
BEGIN
    v_caller_id := auth.uid();

    -- Allow direct database/service-role updates and nested trigger updates (e.g. karma sync, verification promotion)
    IF v_caller_id IS NULL OR pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    SELECT role, guild
    INTO v_caller_role, v_caller_guild
    FROM public.profiles
    WHERE id = v_caller_id;

    IF NEW.restricted_until IS DISTINCT FROM OLD.restricted_until THEN
        IF v_caller_role = 'admin' THEN
            NULL;
        ELSIF v_caller_role = 'mod' THEN
            IF OLD.id = v_caller_id OR OLD.role = 'admin' THEN
                RAISE EXCEPTION 'Moderators cannot modify their own restriction or restrict admins'
                    USING ERRCODE = '42501';
            END IF;
        ELSIF v_caller_role = 'house_mod' THEN
            IF OLD.id = v_caller_id
               OR v_caller_guild IS NULL
               OR v_caller_guild IS DISTINCT FROM OLD.guild
               OR OLD.role IN ('admin', 'mod') THEN
                RAISE EXCEPTION 'House moderators can only restrict non-staff members in their own guild'
                    USING ERRCODE = '42501';
            END IF;
        ELSE
            RAISE EXCEPTION 'Only authorized moderation staff can update restriction status'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        IF NEW.role IS DISTINCT FROM OLD.role THEN
            RAISE EXCEPTION 'Only admins can update user roles'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
            RAISE EXCEPTION 'Only admins can update account types'
                USING ERRCODE = '42501';
        END IF;

        IF v_caller_id <> OLD.id AND (
            NEW.username IS DISTINCT FROM OLD.username OR
            NEW.display_name IS DISTINCT FROM OLD.display_name OR
            NEW.guild IS DISTINCT FROM OLD.guild OR
            NEW.course IS DISTINCT FROM OLD.course OR
            NEW.year_level IS DISTINCT FROM OLD.year_level OR
            NEW.account_type IS DISTINCT FROM OLD.account_type OR
            NEW.bio IS DISTINCT FROM OLD.bio OR
            NEW.avatar_url IS DISTINCT FROM OLD.avatar_url OR
            NEW.karma IS DISTINCT FROM OLD.karma OR
            NEW.show_active_status IS DISTINCT FROM OLD.show_active_status OR
            NEW.last_seen_at IS DISTINCT FROM OLD.last_seen_at OR
            NEW.expo_push_token IS DISTINCT FROM OLD.expo_push_token
        ) THEN
            RAISE EXCEPTION 'Moderators can only update restriction status on other users'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_moderation_fields ON public.profiles;
CREATE TRIGGER trg_guard_profile_moderation_fields
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_profile_moderation_fields();

-- 6. Guard private_profiles.first_name / last_name once the user has an approved verification
CREATE OR REPLACE FUNCTION public.guard_private_profile_names()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
BEGIN
    v_caller_id := auth.uid();

    IF v_caller_id IS NULL OR pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    SELECT role
    INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_caller_role = 'admin' THEN
        RETURN NEW;
    END IF;

    IF (
        NEW.first_name IS DISTINCT FROM OLD.first_name
        OR NEW.last_name IS DISTINCT FROM OLD.last_name
    ) AND EXISTS (
        SELECT 1
        FROM public.id_verifications
        WHERE user_id = OLD.user_id
          AND status = 'approved'
    ) THEN
        RAISE EXCEPTION 'Verified legal name cannot be changed; contact an administrator.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_private_profile_names ON public.private_profiles;
CREATE TRIGGER trg_guard_private_profile_names
    BEFORE UPDATE ON public.private_profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_private_profile_names();

-- 7. Update handle_new_user() to store private first_name/last_name and use neutral member fallbacks
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    raw_username TEXT;
    raw_display_name TEXT;
    raw_first_name TEXT;
    raw_last_name TEXT;
    fallback_username TEXT;
BEGIN
    fallback_username := 'member_' || substr(replace(NEW.id::text, '-', ''), 1, 8);
    raw_username := lower(trim(COALESCE(
        NEW.raw_user_meta_data->>'username',
        split_part(COALESCE(NEW.email, ''), '@', 1),
        ''
    )));
    IF char_length(raw_username) < 2 OR EXISTS (SELECT 1 FROM public.profiles WHERE username = raw_username) THEN
        raw_username := fallback_username;
    END IF;

    raw_display_name := trim(COALESCE(
        NEW.raw_user_meta_data->>'display_name',
        NEW.raw_user_meta_data->>'username',
        split_part(COALESCE(NEW.email, ''), '@', 1),
        'Member'
    ));
    IF char_length(raw_display_name) < 2 THEN
        raw_display_name := 'Member';
    END IF;

    raw_first_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'first_name', '')), '');
    raw_last_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'last_name', '')), '');

    INSERT INTO public.profiles (id, username, display_name)
    VALUES (NEW.id, raw_username, raw_display_name)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.private_profiles (user_id, email, first_name, last_name)
    VALUES (NEW.id, COALESCE(NEW.email, ''), raw_first_name, raw_last_name)
    ON CONFLICT (user_id) DO UPDATE
        SET email = COALESCE(NULLIF(EXCLUDED.email, ''), public.private_profiles.email),
            first_name = COALESCE(public.private_profiles.first_name, EXCLUDED.first_name),
            last_name = COALESCE(public.private_profiles.last_name, EXCLUDED.last_name);

    RETURN NEW;
END;
$$;

-- 8. Update apply_verification_intake_mode() so Instructor submissions bypass auto_approve
CREATE OR REPLACE FUNCTION public.apply_verification_intake_mode()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_mode TEXT;
    v_reject_reason TEXT;
    v_now TIMESTAMPTZ := TIMEZONE('utc'::text, NOW());
BEGIN
    v_caller_id := auth.uid();

    IF v_caller_id IS NOT NULL THEN
        SELECT role
        INTO v_caller_role
        FROM public.profiles
        WHERE id = v_caller_id;

        IF v_caller_role IS DISTINCT FROM 'admin' THEN
            NEW.status := 'pending';
            NEW.reviewed_by := NULL;
            NEW.reviewed_at := NULL;
            NEW.rejection_reason := NULL;
        END IF;
    END IF;

    IF NEW.status IS DISTINCT FROM 'pending' THEN
        RETURN NEW;
    END IF;

    SELECT verification_intake_mode, auto_reject_reason
    INTO v_mode, v_reject_reason
    FROM public.platform_settings
    WHERE id = 1;

    IF v_mode = 'auto_approve' AND NEW.requested_account_type IS DISTINCT FROM 'instructor' THEN
        NEW.status := 'approved';
        NEW.reviewed_at := v_now;
        NEW.rejection_reason := NULL;
        NEW.updated_at := v_now;
    ELSIF v_mode = 'auto_reject' THEN
        NEW.status := 'rejected';
        NEW.reviewed_at := v_now;
        NEW.rejection_reason := COALESCE(
            NULLIF(trim(v_reject_reason), ''),
            'New verifications are currently paused. Please try again later.'
        );
        NEW.updated_at := v_now;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_id_verifications_apply_intake_mode ON public.id_verifications;
CREATE TRIGGER trg_id_verifications_apply_intake_mode
    BEFORE INSERT ON public.id_verifications
    FOR EACH ROW
    EXECUTE FUNCTION public.apply_verification_intake_mode();

-- 9. Promote profiles.account_type to 'instructor' when an Instructor verification is approved
CREATE OR REPLACE FUNCTION public.sync_profile_on_verification_approved()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'approved'
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved')
       AND NEW.requested_account_type = 'instructor' THEN
        UPDATE public.profiles
        SET account_type = 'instructor',
            year_level = COALESCE(year_level, 5),
            updated_at = TIMEZONE('utc'::text, NOW())
        WHERE id = NEW.user_id;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_id_verifications_promote_account_type ON public.id_verifications;
CREATE TRIGGER trg_id_verifications_promote_account_type
    AFTER INSERT OR UPDATE OF status ON public.id_verifications
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_profile_on_verification_approved();

-- 10. Update get_latest_verifications() to return requested_account_type and search legal names
CREATE OR REPLACE FUNCTION public.get_latest_verifications(
    p_status TEXT DEFAULT 'all',
    p_search TEXT DEFAULT '',
    p_limit INT DEFAULT 25,
    p_offset INT DEFAULT 0
)
RETURNS SETOF public.id_verifications
LANGUAGE sql
SECURITY INVOKER
STABLE
SET search_path = public
AS $$
    WITH latest AS (
        SELECT DISTINCT ON (v.user_id)
            v.id,
            v.user_id,
            v.document_url,
            v.status,
            v.rejection_reason,
            v.reviewed_by,
            v.reviewed_at,
            v.created_at,
            v.updated_at,
            v.requested_account_type
        FROM public.id_verifications v
        ORDER BY v.user_id, v.created_at DESC, v.id DESC
    )
    SELECT
        latest.id,
        latest.user_id,
        latest.document_url,
        latest.status,
        latest.rejection_reason,
        latest.reviewed_by,
        latest.reviewed_at,
        latest.created_at,
        latest.updated_at,
        latest.requested_account_type
    FROM latest
    LEFT JOIN public.profiles pr ON pr.id = latest.user_id
    LEFT JOIN public.private_profiles pp ON pp.user_id = latest.user_id
    WHERE (
        COALESCE(NULLIF(trim(p_status), ''), 'all') = 'all'
        OR latest.status = trim(p_status)
    )
      AND (
        COALESCE(trim(p_search), '') = ''
        OR COALESCE(pr.username, '') ILIKE '%' || trim(p_search) || '%'
        OR COALESCE(pp.email, '') ILIKE '%' || trim(p_search) || '%'
        OR COALESCE(pp.first_name, '') ILIKE '%' || trim(p_search) || '%'
        OR COALESCE(pp.last_name, '') ILIKE '%' || trim(p_search) || '%'
        OR concat_ws(' ', pp.first_name, pp.last_name) ILIKE '%' || trim(p_search) || '%'
        OR latest.user_id::text ILIKE '%' || trim(p_search) || '%'
      )
    ORDER BY latest.created_at DESC, latest.id DESC
    LIMIT GREATEST(1, COALESCE(p_limit, 25))
    OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

REVOKE ALL ON FUNCTION public.get_latest_verifications(TEXT, TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_latest_verifications(TEXT, TEXT, INT, INT) TO authenticated;
