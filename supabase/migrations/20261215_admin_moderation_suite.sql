-- Migration: 20261215_admin_moderation_suite.sql
-- 1. Expands moderation_actions audit logs (metadata JSONB + full admin/mod action & target constraints)
-- 2. Adds admin_request_reverification RPC (admin-only, triggers verification re-upload + audit + notification)
-- 3. Adds unified moderation_cases and moderation_case_notes tables with role/house-scoped RLS
-- 4. Adds narrowly authorized, audited get_user_safety_signals RPC (aggregate counts only; never exposes raw block graphs)

-- 1. Expand public.moderation_actions for full admin & moderation audit coverage
ALTER TABLE public.moderation_actions
    ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.moderation_actions
    DROP CONSTRAINT IF EXISTS moderation_actions_target_type_check;

ALTER TABLE public.moderation_actions
    ADD CONSTRAINT moderation_actions_target_type_check
    CHECK (
        target_type IN (
            'post',
            'comment',
            'user',
            'verification',
            'appeal',
            'case',
            'settings'
        )
    );

ALTER TABLE public.moderation_actions
    DROP CONSTRAINT IF EXISTS moderation_actions_action_check;

ALTER TABLE public.moderation_actions
    ADD CONSTRAINT moderation_actions_action_check
    CHECK (
        action IN (
            'dismiss',
            'warn',
            'restrict_24h',
            'restrict_7d',
            'remove_content',
            'lift_restriction',
            'verify_approve',
            'verify_reject',
            'verify_bulk_approve',
            'verify_bulk_reject',
            'verify_reverify',
            'intake_mode_update',
            'user_role_update',
            'user_guild_update',
            'user_account_type_update',
            'user_account_update',
            'user_delete',
            'user_bulk_delete',
            'post_delete',
            'post_bulk_delete',
            'report_assign',
            'report_bulk_dismiss',
            'appeal_approve',
            'appeal_reject',
            'case_create',
            'case_assign',
            'case_priority_update',
            'case_status_update',
            'case_note_add',
            'safety_signals_view'
        )
    );

-- 2. Admin reverification RPC
CREATE OR REPLACE FUNCTION public.admin_request_reverification(
    p_target_user_id UUID,
    p_reason TEXT DEFAULT NULL
)
RETURNS public.id_verifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := auth.uid();
    v_actor_role TEXT;
    v_target_role TEXT;
    v_target_guild TEXT;
    v_target_account_type TEXT;
    v_latest_doc_url TEXT;
    v_now TIMESTAMPTZ := TIMEZONE('utc'::text, NOW());
    v_reason TEXT;
    v_inserted public.id_verifications;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT role INTO v_actor_role
    FROM public.profiles
    WHERE id = v_actor_id;

    IF v_actor_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Only administrators can require user reverification.';
    END IF;

    SELECT role, guild, COALESCE(account_type, 'student')
    INTO v_target_role, v_target_guild, v_target_account_type
    FROM public.profiles
    WHERE id = p_target_user_id;

    IF v_target_role IS NULL THEN
        RAISE EXCEPTION 'Target user profile not found.';
    END IF;

    IF v_target_role = 'admin' THEN
        RAISE EXCEPTION 'Cannot force reverification on an administrator account.';
    END IF;

    SELECT document_url, COALESCE(requested_account_type, v_target_account_type)
    INTO v_latest_doc_url, v_target_account_type
    FROM public.id_verifications
    WHERE user_id = p_target_user_id
    ORDER BY created_at DESC, id DESC
    LIMIT 1;

    v_reason := COALESCE(
        NULLIF(trim(p_reason), ''),
        'An administrator has requested that you re-verify your GCT ID. Please upload a fresh, clear photo of your ID.'
    );

    INSERT INTO public.id_verifications (
        user_id,
        document_url,
        status,
        rejection_reason,
        reviewed_by,
        reviewed_at,
        requested_account_type,
        created_at,
        updated_at
    )
    VALUES (
        p_target_user_id,
        COALESCE(NULLIF(trim(v_latest_doc_url), ''), 'reverification-required'),
        'rejected',
        v_reason,
        v_actor_id,
        v_now,
        v_target_account_type,
        v_now,
        v_now
    )
    RETURNING * INTO v_inserted;

    INSERT INTO public.moderation_actions (
        actor_id,
        target_user_id,
        target_type,
        target_id,
        guild,
        action,
        moderator_note,
        public_explanation,
        report_ids,
        metadata,
        created_at
    )
    VALUES (
        v_actor_id,
        p_target_user_id,
        'verification',
        v_inserted.id,
        v_target_guild,
        'verify_reverify',
        v_reason,
        v_reason,
        ARRAY[]::UUID[],
        jsonb_build_object('requested_account_type', v_target_account_type),
        v_now
    );

    INSERT INTO public.notifications (
        recipient_id,
        actor_id,
        type,
        title,
        body,
        profile_id,
        data,
        created_at
    )
    VALUES (
        p_target_user_id,
        v_actor_id,
        'moderation',
        'ID Reverification Required',
        v_reason,
        p_target_user_id,
        jsonb_build_object(
            'type', 'moderation',
            'verificationId', v_inserted.id,
            'action', 'verify_reverify'
        ),
        v_now
    );

    RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_request_reverification(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_request_reverification(UUID, TEXT) TO authenticated;

-- 3. Unified moderation cases & internal notes
CREATE TABLE IF NOT EXISTS public.moderation_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment', 'user', 'appeal')),
    target_id UUID NOT NULL,
    guild TEXT CHECK (guild IN ('octagram', 'chameleon', 'blue_jays')),
    title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 180),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    report_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    action_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    appeal_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_status_priority
    ON public.moderation_cases (status, priority, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_assigned
    ON public.moderation_cases (assigned_to, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_subject
    ON public.moderation_cases (subject_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_guild_status
    ON public.moderation_cases (guild, status, created_at DESC);

ALTER TABLE public.moderation_cases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins and mods can manage all moderation cases" ON public.moderation_cases;
CREATE POLICY "Admins and mods can manage all moderation cases"
    ON public.moderation_cases FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

DROP POLICY IF EXISTS "House mods can manage guild moderation cases" ON public.moderation_cases;
CREATE POLICY "House mods can manage guild moderation cases"
    ON public.moderation_cases FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.moderation_cases.guild
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.moderation_cases.guild
        )
    );

CREATE TABLE IF NOT EXISTS public.moderation_case_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES public.moderation_cases(id) ON DELETE CASCADE,
    author_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

CREATE INDEX IF NOT EXISTS idx_moderation_case_notes_case_created
    ON public.moderation_case_notes (case_id, created_at ASC);

ALTER TABLE public.moderation_case_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can view accessible case notes" ON public.moderation_case_notes;
CREATE POLICY "Staff can view accessible case notes"
    ON public.moderation_case_notes FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.moderation_cases mc
            WHERE mc.id = moderation_case_notes.case_id
        )
    );

DROP POLICY IF EXISTS "Staff can insert notes on accessible cases" ON public.moderation_case_notes;
CREATE POLICY "Staff can insert notes on accessible cases"
    ON public.moderation_case_notes FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = author_id
        AND EXISTS (
            SELECT 1 FROM public.moderation_cases mc
            WHERE mc.id = moderation_case_notes.case_id
        )
    );

-- 4. Narrowly authorized, audited user safety signals RPC (aggregate counts only; never exposes raw block graphs)
CREATE OR REPLACE FUNCTION public.get_user_safety_signals(
    p_target_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := auth.uid();
    v_actor_role TEXT;
    v_actor_guild TEXT;
    v_target_guild TEXT;
    v_blocked_by_count INT := 0;
    v_blocked_by_30d_count INT := 0;
    v_blocking_count INT := 0;
    v_reports_against_count INT := 0;
    v_open_reports_against_count INT := 0;
    v_actions_count INT := 0;
    v_appeals_count INT := 0;
    v_now TIMESTAMPTZ := TIMEZONE('utc'::text, NOW());
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT role, guild INTO v_actor_role, v_actor_guild
    FROM public.profiles
    WHERE id = v_actor_id;

    SELECT guild INTO v_target_guild
    FROM public.profiles
    WHERE id = p_target_user_id;

    IF v_actor_role NOT IN ('admin', 'mod', 'house_mod') THEN
        RAISE EXCEPTION 'Not authorized to inspect user safety signals.';
    END IF;

    IF v_actor_role = 'house_mod' THEN
        IF v_actor_guild IS NULL OR v_target_guild IS DISTINCT FROM v_actor_guild THEN
            RAISE EXCEPTION 'House moderators can only inspect safety signals within their assigned house.';
        END IF;
    END IF;

    SELECT
        COUNT(*) FILTER (WHERE blocked_id = p_target_user_id),
        COUNT(*) FILTER (
            WHERE blocked_id = p_target_user_id
              AND created_at >= (v_now - INTERVAL '30 days')
        ),
        COUNT(*) FILTER (WHERE blocker_id = p_target_user_id)
    INTO v_blocked_by_count, v_blocked_by_30d_count, v_blocking_count
    FROM public.user_blocks
    WHERE blocked_id = p_target_user_id OR blocker_id = p_target_user_id;

    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE r.status = 'open')
    INTO v_reports_against_count, v_open_reports_against_count
    FROM public.reports r
    LEFT JOIN public.posts p ON r.target_type = 'post' AND p.id = r.target_id
    LEFT JOIN public.comments c ON r.target_type = 'comment' AND c.id = r.target_id
    WHERE (r.target_type = 'post' AND p.author_id = p_target_user_id)
       OR (r.target_type = 'comment' AND c.author_id = p_target_user_id);

    SELECT COUNT(*) INTO v_actions_count
    FROM public.moderation_actions
    WHERE target_user_id = p_target_user_id
      AND action IN ('warn', 'restrict_24h', 'restrict_7d', 'remove_content', 'lift_restriction');

    SELECT COUNT(*) INTO v_appeals_count
    FROM public.moderation_appeals
    WHERE appellant_id = p_target_user_id;

    -- Always audit staff inspection of safety signals
    INSERT INTO public.moderation_actions (
        actor_id,
        target_user_id,
        target_type,
        target_id,
        guild,
        action,
        moderator_note,
        report_ids,
        metadata,
        created_at
    )
    VALUES (
        v_actor_id,
        p_target_user_id,
        'user',
        p_target_user_id,
        COALESCE(v_target_guild, v_actor_guild),
        'safety_signals_view',
        'Viewed aggregate user safety signals.',
        ARRAY[]::UUID[],
        jsonb_build_object(
            'blocked_by_count', v_blocked_by_count,
            'reports_against_count', v_reports_against_count
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'blocked_by_count', v_blocked_by_count,
        'blocked_by_30d_count', v_blocked_by_30d_count,
        'blocking_count', v_blocking_count,
        'reports_against_count', v_reports_against_count,
        'open_reports_against_count', v_open_reports_against_count,
        'actions_count', v_actions_count,
        'appeals_count', v_appeals_count
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_safety_signals(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_safety_signals(UUID) TO authenticated;
