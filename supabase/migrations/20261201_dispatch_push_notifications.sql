-- Migration: 20261201_dispatch_push_notifications.sql
-- Enables official dispatch notifications and pushes them via the existing
-- notifications -> pg_net -> send-push Edge Function pipeline.

-- 1. Allow dispatch authors to control whether a dispatch triggers a device push
ALTER TABLE public.posts
    ADD COLUMN IF NOT EXISTS send_push BOOLEAN NOT NULL DEFAULT true;

-- 2. Extend public.notifications.type CHECK constraint to include 'dispatch'
ALTER TABLE public.notifications
    DROP CONSTRAINT IF EXISTS notifications_type_check;

ALTER TABLE public.notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN ('comment', 'reply', 'mention', 'message', 'moderation', 'dispatch'));

-- 3. Add per-user preference for official dispatch notifications
ALTER TABLE public.notification_preferences
    ADD COLUMN IF NOT EXISTS dispatches_enabled BOOLEAN NOT NULL DEFAULT true;

-- 4. Server-side trigger to create 'dispatch' notifications when a dispatch post is published
CREATE OR REPLACE FUNCTION public.handle_dispatch_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_username TEXT;
    v_prefix TEXT;
    v_title TEXT;
    v_body TEXT;
    v_send_push BOOLEAN;
    v_payload JSONB;
BEGIN
    IF NEW.post_type IS DISTINCT FROM 'dispatch' THEN
        RETURN NEW;
    END IF;

    SELECT username
    INTO v_actor_username
    FROM public.profiles
    WHERE id = NEW.author_id;

    v_prefix := CASE NEW.guild
        WHEN 'octagram' THEN 'OCTAGRAM DISPATCH'
        WHEN 'chameleon' THEN 'CHAMELEON DISPATCH'
        WHEN 'blue_jays' THEN 'BLUE JAYS DISPATCH'
        ELSE 'GLOBAL DISPATCH'
    END;

    v_title := v_prefix || ': ' || left(
        trim(COALESCE(NULLIF(trim(NEW.title), ''), 'New Official Dispatch')),
        90
    );

    v_body := left(
        trim(COALESCE(NULLIF(trim(NEW.content), ''), NEW.title, 'New official dispatch posted.')),
        140
    );

    v_send_push := COALESCE(NEW.send_push, true);

    v_payload := jsonb_build_object(
        'actor_username', v_actor_username,
        'post_title', NEW.title,
        'guild', NEW.guild,
        'event_date', NEW.event_date,
        'event_location', NEW.event_location,
        'send_push', v_send_push
    );

    INSERT INTO public.notifications (
        recipient_id,
        actor_id,
        type,
        title,
        body,
        post_id,
        data
    )
    SELECT
        p.id,
        NEW.author_id,
        'dispatch',
        v_title,
        v_body,
        NEW.id,
        v_payload
    FROM public.profiles p
    LEFT JOIN public.notification_preferences np ON np.user_id = p.id
    WHERE p.id <> NEW.author_id
      AND COALESCE(np.dispatches_enabled, true) = true
      AND (
          NEW.guild IS NULL
          OR p.guild = NEW.guild
      );

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_on_dispatch_insert ON public.posts;
CREATE TRIGGER notify_on_dispatch_insert
    AFTER INSERT ON public.posts
    FOR EACH ROW
    WHEN (NEW.post_type = 'dispatch')
    EXECUTE FUNCTION public.handle_dispatch_notifications();

-- 5. Respect per-notification send_push opt-out before invoking send-push Edge Function
CREATE OR REPLACE FUNCTION public.dispatch_push_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, vault
AS $$
DECLARE
    v_supabase_url TEXT;
    v_webhook_secret TEXT;
    v_headers JSONB;
BEGIN
    IF COALESCE(NEW.data->>'send_push', 'true') = 'false' THEN
        RETURN NEW;
    END IF;

    BEGIN
        SELECT decrypted_secret
        INTO v_supabase_url
        FROM vault.decrypted_secrets
        WHERE name = 'supabase_url'
        LIMIT 1;

        SELECT decrypted_secret
        INTO v_webhook_secret
        FROM vault.decrypted_secrets
        WHERE name = 'push_webhook_secret'
        LIMIT 1;
    EXCEPTION
        WHEN OTHERS THEN
            RAISE WARNING '[dispatch_push_notification] Unable to read Vault secrets: %', SQLERRM;
            RETURN NEW;
    END;

    v_supabase_url := NULLIF(trim(COALESCE(v_supabase_url, '')), '');
    IF v_supabase_url IS NULL THEN
        RETURN NEW;
    END IF;

    v_headers := jsonb_build_object('Content-Type', 'application/json');
    IF NULLIF(trim(COALESCE(v_webhook_secret, '')), '') IS NOT NULL THEN
        v_headers := v_headers || jsonb_build_object(
            'x-webhook-secret',
            trim(v_webhook_secret)
        );
    END IF;

    BEGIN
        PERFORM net.http_post(
            url := rtrim(v_supabase_url, '/') || '/functions/v1/send-push',
            headers := v_headers,
            body := jsonb_build_object(
                'type', 'INSERT',
                'table', 'notifications',
                'schema', 'public',
                'record', to_jsonb(NEW)
            )
        );
    EXCEPTION
        WHEN OTHERS THEN
            RAISE WARNING '[dispatch_push_notification] pg_net request failed: %', SQLERRM;
    END;

    RETURN NEW;
END;
$$;
