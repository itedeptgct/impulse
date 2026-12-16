-- User profile customization: custom uploaded banners and social media links

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS banner_url TEXT,
    ADD COLUMN IF NOT EXISTS social_links JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'profiles_social_links_object_chk'
          AND conrelid = 'public.profiles'::regclass
    ) THEN
        ALTER TABLE public.profiles
            ADD CONSTRAINT profiles_social_links_object_chk
            CHECK (jsonb_typeof(social_links) = 'object');
    END IF;
END;
$$;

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
            NEW.banner_url IS DISTINCT FROM OLD.banner_url OR
            NEW.social_links IS DISTINCT FROM OLD.social_links OR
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
