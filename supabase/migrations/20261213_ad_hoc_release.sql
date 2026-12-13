-- Migration: 20261213_ad_hoc_release.sql
-- 1. Adds per-conversation notification muting (conversation_participants.is_muted)
--    and suppresses notification/push generation for muted conversations.
-- 2. Grants admins INSERT/UPDATE access on public.private_profiles so direct legal name
--    updates (first_name, last_name) succeed reliably.
-- 3. Adds public.get_admin_users(...) RPC for complete, deterministically paginated
--    user directory queries with role, status, verification, guild, account_type, and sort filters.

-- 1. Conversation muting
ALTER TABLE public.conversation_participants
    ADD COLUMN IF NOT EXISTS is_muted BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.handle_message_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_name TEXT;
    v_actor_username TEXT;
    v_conv_type TEXT;
    v_conv_title TEXT;
    v_notif_title TEXT;
    v_body TEXT;
    v_payload JSONB;
BEGIN
    IF NEW.message_type = 'system' THEN
        RETURN NEW;
    END IF;

    SELECT
        COALESCE(NULLIF(trim(display_name), ''), username, 'Someone'),
        username
    INTO v_actor_name, v_actor_username
    FROM public.profiles
    WHERE id = NEW.sender_id;

    v_actor_name := COALESCE(v_actor_name, 'Someone');

    SELECT type, title
    INTO v_conv_type, v_conv_title
    FROM public.conversations
    WHERE id = NEW.conversation_id;

    IF v_conv_type = 'group' AND NULLIF(trim(COALESCE(v_conv_title, '')), '') IS NOT NULL THEN
        v_notif_title := v_actor_name || ' in ' || trim(v_conv_title);
    ELSE
        v_notif_title := v_actor_name;
    END IF;

    IF NEW.content IS NOT NULL AND length(trim(NEW.content)) > 0 THEN
        v_body := left(trim(NEW.content), 140);
    ELSIF NEW.shared_post_id IS NOT NULL THEN
        v_body := 'Shared a post';
    ELSIF (NEW.media_urls IS NOT NULL AND array_length(NEW.media_urls, 1) > 0)
       OR (NEW.attachments IS NOT NULL AND jsonb_typeof(NEW.attachments) = 'array' AND jsonb_array_length(NEW.attachments) > 0) THEN
        v_body := 'Sent an attachment';
    ELSE
        v_body := 'Sent a message';
    END IF;

    v_payload := jsonb_build_object(
        'actor_username', v_actor_username,
        'message_id', NEW.id,
        'conversation_type', COALESCE(v_conv_type, 'direct')
    );

    INSERT INTO public.notifications (
        recipient_id, actor_id, type, title, body, conversation_id, data
    )
    SELECT
        cp.user_id,
        NEW.sender_id,
        'message',
        v_notif_title,
        v_body,
        NEW.conversation_id,
        v_payload
    FROM public.conversation_participants cp
    LEFT JOIN public.notification_preferences np ON np.user_id = cp.user_id
    WHERE cp.conversation_id = NEW.conversation_id
      AND cp.user_id <> NEW.sender_id
      AND COALESCE(cp.is_muted, FALSE) = FALSE
      AND COALESCE(np.messages_enabled, true) = true;

    RETURN NEW;
END;
$$;

-- 2. Admin write policies on private_profiles (for first_name / last_name updates)
DROP POLICY IF EXISTS "Admins can insert private profiles" ON public.private_profiles;
CREATE POLICY "Admins can insert private profiles"
    ON public.private_profiles FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

DROP POLICY IF EXISTS "Admins can update private profiles" ON public.private_profiles;
CREATE POLICY "Admins can update private profiles"
    ON public.private_profiles FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- 3. Complete Admin User Directory RPC
CREATE OR REPLACE FUNCTION public.get_admin_users(
    p_search TEXT DEFAULT '',
    p_role TEXT DEFAULT 'all',
    p_status TEXT DEFAULT 'all',
    p_verification TEXT DEFAULT 'all',
    p_guild TEXT DEFAULT 'all',
    p_account_type TEXT DEFAULT 'all',
    p_sort TEXT DEFAULT 'newest',
    p_limit INT DEFAULT 50,
    p_offset INT DEFAULT 0
)
RETURNS TABLE (
    id UUID,
    username TEXT,
    display_name TEXT,
    avatar_url TEXT,
    role TEXT,
    account_type TEXT,
    guild TEXT,
    karma INTEGER,
    restricted_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    email TEXT,
    first_name TEXT,
    last_name TEXT,
    verification_id UUID,
    verification_status TEXT,
    verification_requested_account_type TEXT,
    verification_rejection_reason TEXT,
    verification_document_url TEXT,
    verification_reviewed_by UUID,
    verification_reviewed_at TIMESTAMPTZ,
    verification_created_at TIMESTAMPTZ,
    verification_updated_at TIMESTAMPTZ,
    total_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_search TEXT := COALESCE(trim(p_search), '');
    v_role TEXT := COALESCE(NULLIF(trim(p_role), ''), 'all');
    v_status TEXT := COALESCE(NULLIF(trim(p_status), ''), 'all');
    v_verification TEXT := COALESCE(NULLIF(trim(p_verification), ''), 'all');
    v_guild TEXT := COALESCE(NULLIF(trim(p_guild), ''), 'all');
    v_account_type TEXT := COALESCE(NULLIF(trim(p_account_type), ''), 'all');
    v_sort TEXT := COALESCE(NULLIF(trim(p_sort), ''), 'newest');
    v_limit INT := GREATEST(1, LEAST(200, COALESCE(p_limit, 50)));
    v_offset INT := GREATEST(0, COALESCE(p_offset, 0));
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    SELECT pr.role
    INTO v_caller_role
    FROM public.profiles pr
    WHERE pr.id = v_caller_id;

    IF v_caller_role NOT IN ('admin', 'mod') THEN
        RAISE EXCEPTION 'Forbidden: Staff privileges required'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        p.username,
        p.display_name,
        p.avatar_url,
        p.role,
        p.account_type,
        p.guild,
        p.karma,
        p.restricted_until,
        p.created_at,
        p.updated_at,
        COALESCE(pp.email, '')::TEXT AS email,
        pp.first_name,
        pp.last_name,
        lv.id AS verification_id,
        lv.status AS verification_status,
        lv.requested_account_type AS verification_requested_account_type,
        lv.rejection_reason AS verification_rejection_reason,
        lv.document_url AS verification_document_url,
        lv.reviewed_by AS verification_reviewed_by,
        lv.reviewed_at AS verification_reviewed_at,
        lv.created_at AS verification_created_at,
        lv.updated_at AS verification_updated_at,
        COUNT(*) OVER() AS total_count
    FROM public.profiles p
    LEFT JOIN public.private_profiles pp ON pp.user_id = p.id
    LEFT JOIN LATERAL (
        SELECT
            v.id,
            v.status,
            v.requested_account_type,
            v.rejection_reason,
            v.document_url,
            v.reviewed_by,
            v.reviewed_at,
            v.created_at,
            v.updated_at
        FROM public.id_verifications v
        WHERE v.user_id = p.id
        ORDER BY v.created_at DESC, v.id DESC
        LIMIT 1
    ) lv ON TRUE
    WHERE (v_role = 'all' OR p.role = v_role)
      AND (
          v_status = 'all'
          OR (v_status = 'restricted' AND p.restricted_until IS NOT NULL AND p.restricted_until > NOW())
          OR (v_status = 'active' AND (p.restricted_until IS NULL OR p.restricted_until <= NOW()))
      )
      AND (
          v_verification = 'all'
          OR (v_verification = 'none' AND lv.id IS NULL)
          OR (v_verification <> 'none' AND lv.status = v_verification)
      )
      AND (
          v_guild = 'all'
          OR (v_guild = 'none' AND p.guild IS NULL)
          OR (v_guild <> 'none' AND p.guild = v_guild)
      )
      AND (v_account_type = 'all' OR p.account_type = v_account_type)
      AND (
          v_search = ''
          OR COALESCE(p.username, '') ILIKE '%' || v_search || '%'
          OR COALESCE(p.display_name, '') ILIKE '%' || v_search || '%'
          OR COALESCE(pp.email, '') ILIKE '%' || v_search || '%'
          OR COALESCE(pp.first_name, '') ILIKE '%' || v_search || '%'
          OR COALESCE(pp.last_name, '') ILIKE '%' || v_search || '%'
          OR concat_ws(' ', pp.first_name, pp.last_name) ILIKE '%' || v_search || '%'
          OR p.id::text ILIKE '%' || v_search || '%'
      )
    ORDER BY
        CASE WHEN v_sort = 'oldest' THEN p.created_at END ASC NULLS LAST,
        CASE WHEN v_sort = 'karma' THEN p.karma END DESC NULLS LAST,
        CASE WHEN v_sort = 'name' THEN lower(p.username) END ASC NULLS LAST,
        CASE WHEN v_sort NOT IN ('oldest', 'name') THEN p.created_at END DESC NULLS LAST,
        CASE WHEN v_sort IN ('oldest', 'name') THEN p.id END ASC,
        p.id DESC
    LIMIT v_limit
    OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_users(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_users(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, INT) TO authenticated;
