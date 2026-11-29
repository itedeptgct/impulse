-- Migration: 20261129_admin_panel_upgrade.sql
-- Adds singleton platform_settings table, server-enforced verification intake mode trigger,
-- latest-per-user verification RPC, and 'lift_restriction' action in moderation_actions.

-- 1. Singleton public.platform_settings table & RLS
CREATE TABLE IF NOT EXISTS public.platform_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    verification_intake_mode TEXT NOT NULL DEFAULT 'manual'
        CHECK (verification_intake_mode IN ('manual', 'auto_approve', 'auto_reject')),
    auto_reject_reason TEXT NOT NULL
        DEFAULT 'New student verifications are currently paused. Please try again later.',
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

INSERT INTO public.platform_settings (id, verification_intake_mode)
VALUES (1, 'manual')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view platform settings" ON public.platform_settings;
CREATE POLICY "Authenticated users can view platform settings"
    ON public.platform_settings FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Admins can update platform settings" ON public.platform_settings;
CREATE POLICY "Admins can update platform settings"
    ON public.platform_settings FOR UPDATE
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

-- 2. Server-enforced BEFORE INSERT trigger on public.id_verifications
CREATE OR REPLACE FUNCTION public.apply_verification_intake_mode()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_mode TEXT;
    v_reject_reason TEXT;
    v_now TIMESTAMPTZ := TIMEZONE('utc'::text, NOW());
BEGIN
    IF NEW.status IS DISTINCT FROM 'pending' THEN
        RETURN NEW;
    END IF;

    SELECT verification_intake_mode, auto_reject_reason
    INTO v_mode, v_reject_reason
    FROM public.platform_settings
    WHERE id = 1;

    IF v_mode = 'auto_approve' THEN
        NEW.status := 'approved';
        NEW.reviewed_at := v_now;
        NEW.rejection_reason := NULL;
        NEW.updated_at := v_now;
    ELSIF v_mode = 'auto_reject' THEN
        NEW.status := 'rejected';
        NEW.reviewed_at := v_now;
        NEW.rejection_reason := COALESCE(
            NULLIF(trim(v_reject_reason), ''),
            'New student verifications are currently paused. Please try again later.'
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

-- 3. SECURITY INVOKER RPC returning latest verification row per user_id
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
            v.updated_at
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
        latest.updated_at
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
        OR latest.user_id::text ILIKE '%' || trim(p_search) || '%'
      )
    ORDER BY latest.created_at DESC, latest.id DESC
    LIMIT GREATEST(1, COALESCE(p_limit, 25))
    OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

REVOKE ALL ON FUNCTION public.get_latest_verifications(TEXT, TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_latest_verifications(TEXT, TEXT, INT, INT) TO authenticated;

-- 4. Allow 'lift_restriction' in public.moderation_actions audit table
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
            'lift_restriction'
        )
    );
