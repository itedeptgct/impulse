-- Migration: 20261216_moderation_restrict_durations.sql
-- Expand reports.resolution_action, moderation_actions.action, and get_user_safety_signals
-- to support 1h, 6h, 24h (1 day), 3d, and 7d (1 week) restriction durations.

ALTER TABLE public.reports
    DROP CONSTRAINT IF EXISTS reports_resolution_action_check;

ALTER TABLE public.reports
    ADD CONSTRAINT reports_resolution_action_check
    CHECK (
        resolution_action IN (
            'dismiss',
            'warn',
            'restrict_1h',
            'restrict_6h',
            'restrict_24h',
            'restrict_3d',
            'restrict_7d',
            'remove_content'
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
            'restrict_1h',
            'restrict_6h',
            'restrict_24h',
            'restrict_3d',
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
      AND action IN (
          'warn',
          'restrict_1h',
          'restrict_6h',
          'restrict_24h',
          'restrict_3d',
          'restrict_7d',
          'remove_content',
          'lift_restriction'
      );

    SELECT COUNT(*) INTO v_appeals_count
    FROM public.moderation_appeals
    WHERE appellant_id = p_target_user_id;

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
