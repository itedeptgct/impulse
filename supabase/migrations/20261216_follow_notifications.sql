-- Migration: 20261216_follow_notifications.sql
-- Adds 'follow' notification type, per-user follows_enabled preference,
-- and a trigger on public.user_follows to notify users when someone follows them.

-- 1. Extend public.notifications.type CHECK constraint to include 'follow'
ALTER TABLE public.notifications
    DROP CONSTRAINT IF EXISTS notifications_type_check;

ALTER TABLE public.notifications
    ADD CONSTRAINT notifications_type_check
    CHECK (type IN ('comment', 'reply', 'mention', 'message', 'moderation', 'dispatch', 'follow'));

-- 2. Add per-user preference for follow notifications
ALTER TABLE public.notification_preferences
    ADD COLUMN IF NOT EXISTS follows_enabled BOOLEAN NOT NULL DEFAULT true;

-- 3. Server-side trigger to create 'follow' notifications on user_follows inserts
CREATE OR REPLACE FUNCTION public.handle_follow_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_name TEXT;
    v_actor_username TEXT;
    v_title TEXT;
    v_body TEXT;
    v_payload JSONB;
BEGIN
    IF NEW.follower_id = NEW.following_id THEN
        RETURN NEW;
    END IF;

    IF public.is_user_blocked_between(NEW.follower_id, NEW.following_id) THEN
        RETURN NEW;
    END IF;

    IF NOT COALESCE(
        (SELECT np.follows_enabled FROM public.notification_preferences np WHERE np.user_id = NEW.following_id),
        true
    ) THEN
        RETURN NEW;
    END IF;

    -- Prevent rapid follow/unfollow notification spam within 1 hour
    IF EXISTS (
        SELECT 1
        FROM public.notifications n
        WHERE n.recipient_id = NEW.following_id
          AND n.actor_id = NEW.follower_id
          AND n.type = 'follow'
          AND n.created_at > NOW() - INTERVAL '1 hour'
    ) THEN
        RETURN NEW;
    END IF;

    SELECT
        COALESCE(NULLIF(trim(display_name), ''), username, 'Someone'),
        username
    INTO v_actor_name, v_actor_username
    FROM public.profiles
    WHERE id = NEW.follower_id;

    v_actor_name := COALESCE(v_actor_name, 'Someone');
    v_title := v_actor_name || ' started following you';
    v_body := CASE
        WHEN v_actor_username IS NOT NULL AND length(trim(v_actor_username)) > 0
            THEN '@' || v_actor_username || ' is now following your posts.'
        ELSE 'Tap to view their profile.'
    END;

    v_payload := jsonb_build_object(
        'actor_name', v_actor_name,
        'actor_username', v_actor_username,
        'follower_id', NEW.follower_id
    );

    INSERT INTO public.notifications (
        recipient_id,
        actor_id,
        type,
        title,
        body,
        profile_id,
        data
    )
    VALUES (
        NEW.following_id,
        NEW.follower_id,
        'follow',
        v_title,
        v_body,
        NEW.follower_id,
        v_payload
    );

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_on_user_follow_insert ON public.user_follows;
CREATE TRIGGER notify_on_user_follow_insert
    AFTER INSERT ON public.user_follows
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_follow_notifications();
