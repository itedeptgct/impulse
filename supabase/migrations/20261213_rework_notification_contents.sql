-- Migration: 20261213_rework_notification_contents.sql
-- Reworks server-side notification titles, bodies, and metadata payloads
-- so push notifications and in-app notifications share clean, rich copy.

CREATE OR REPLACE FUNCTION public.handle_comment_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_name TEXT;
    v_actor_username TEXT;
    v_post_author_id UUID;
    v_post_title TEXT;
    v_post_visibility TEXT;
    v_post_guild TEXT;
    v_parent_author_id UUID;
    v_preview TEXT;
    v_short_post_title TEXT;
    v_payload JSONB;
BEGIN
    SELECT
        COALESCE(NULLIF(trim(display_name), ''), username, 'Someone'),
        username
    INTO v_actor_name, v_actor_username
    FROM public.profiles
    WHERE id = NEW.author_id;

    v_actor_name := COALESCE(v_actor_name, 'Someone');

    SELECT author_id, title, visibility, guild
    INTO v_post_author_id, v_post_title, v_post_visibility, v_post_guild
    FROM public.posts
    WHERE id = NEW.post_id;

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    IF NEW.parent_id IS NOT NULL THEN
        SELECT author_id
        INTO v_parent_author_id
        FROM public.comments
        WHERE id = NEW.parent_id;
    END IF;

    v_preview := left(
        regexp_replace(trim(COALESCE(NEW.content, '')), '\s+', ' ', 'g'),
        160
    );
    v_short_post_title := left(
        regexp_replace(trim(COALESCE(v_post_title, '')), '\s+', ' ', 'g'),
        48
    );

    v_payload := jsonb_build_object(
        'actor_name', v_actor_name,
        'actor_username', v_actor_username,
        'post_title', v_post_title,
        'mention_source', 'comment'
    );

    -- 1) Reply notification to parent comment author
    IF NEW.parent_id IS NOT NULL
       AND v_parent_author_id IS NOT NULL
       AND v_parent_author_id <> NEW.author_id
       AND COALESCE(
           (SELECT np.replies_enabled FROM public.notification_preferences np WHERE np.user_id = v_parent_author_id),
           true
       ) THEN
        INSERT INTO public.notifications (
            recipient_id, actor_id, type, title, body, post_id, comment_id, data
        )
        VALUES (
            v_parent_author_id,
            NEW.author_id,
            'reply',
            v_actor_name || ' replied to your comment',
            COALESCE(NULLIF(v_preview, ''), 'Tap to view the reply.'),
            NEW.post_id,
            NEW.id,
            v_payload
        );
    END IF;

    -- 2) Comment notification to post author (skip if same as actor or already notified as parent_author)
    IF v_post_author_id IS NOT NULL
       AND v_post_author_id <> NEW.author_id
       AND (v_parent_author_id IS NULL OR v_post_author_id <> v_parent_author_id)
       AND COALESCE(
           (SELECT np.comments_enabled FROM public.notification_preferences np WHERE np.user_id = v_post_author_id),
           true
       ) THEN
        INSERT INTO public.notifications (
            recipient_id, actor_id, type, title, body, post_id, comment_id, data
        )
        VALUES (
            v_post_author_id,
            NEW.author_id,
            'comment',
            CASE
                WHEN length(v_short_post_title) > 0 THEN v_actor_name || ' commented on "' || v_short_post_title || '"'
                ELSE v_actor_name || ' commented on your post'
            END,
            COALESCE(NULLIF(v_preview, ''), 'Tap to view the comment.'),
            NEW.post_id,
            NEW.id,
            v_payload
        );
    END IF;

    -- 3) @mention notifications (dedup against actor, parent_author, and post_author; enforce house visibility)
    INSERT INTO public.notifications (
        recipient_id, actor_id, type, title, body, post_id, comment_id, data
    )
    SELECT
        p.id,
        NEW.author_id,
        'mention',
        v_actor_name || ' mentioned you in a comment',
        COALESCE(NULLIF(v_preview, ''), 'Tap to view where you were mentioned.'),
        NEW.post_id,
        NEW.id,
        v_payload
    FROM (
        SELECT DISTINCT lower(m[1]) AS uname
        FROM regexp_matches(COALESCE(NEW.content, ''), '@([A-Za-z0-9_]{1,20})', 'g') AS m
    ) AS mentioned
    JOIN public.profiles p ON lower(p.username) = mentioned.uname
    LEFT JOIN public.notification_preferences np ON np.user_id = p.id
    WHERE p.id <> NEW.author_id
      AND (v_parent_author_id IS NULL OR p.id <> v_parent_author_id)
      AND (v_post_author_id IS NULL OR p.id <> v_post_author_id)
      AND COALESCE(np.mentions_enabled, true) = true
      AND (
          v_post_visibility <> 'house'
          OR v_post_guild IS NULL
          OR p.guild = v_post_guild
          OR p.role = 'admin'
      );

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_post_mention_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_name TEXT;
    v_actor_username TEXT;
    v_preview TEXT;
    v_payload JSONB;
BEGIN
    SELECT
        COALESCE(NULLIF(trim(display_name), ''), username, 'Someone'),
        username
    INTO v_actor_name, v_actor_username
    FROM public.profiles
    WHERE id = NEW.author_id;

    v_actor_name := COALESCE(v_actor_name, 'Someone');
    v_preview := left(
        regexp_replace(
            trim(COALESCE(NULLIF(trim(NEW.title), ''), NEW.content, '')),
            '\s+',
            ' ',
            'g'
        ),
        160
    );
    v_payload := jsonb_build_object(
        'actor_name', v_actor_name,
        'actor_username', v_actor_username,
        'post_title', NEW.title,
        'mention_source', 'post'
    );

    INSERT INTO public.notifications (
        recipient_id, actor_id, type, title, body, post_id, data
    )
    SELECT
        p.id,
        NEW.author_id,
        'mention',
        v_actor_name || ' mentioned you in a post',
        COALESCE(NULLIF(v_preview, ''), 'Tap to view where you were mentioned.'),
        NEW.id,
        v_payload
    FROM (
        SELECT DISTINCT lower(m[1]) AS uname
        FROM regexp_matches(
            COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.content, ''),
            '@([A-Za-z0-9_]{1,20})',
            'g'
        ) AS m
    ) AS mentioned
    JOIN public.profiles p ON lower(p.username) = mentioned.uname
    LEFT JOIN public.notification_preferences np ON np.user_id = p.id
    WHERE p.id <> NEW.author_id
      AND COALESCE(np.mentions_enabled, true) = true
      AND (
          NEW.visibility <> 'house'
          OR NEW.guild IS NULL
          OR p.guild = NEW.guild
          OR p.role = 'admin'
      );

    RETURN NEW;
END;
$$;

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
    v_clean_conv_title TEXT;
    v_notif_title TEXT;
    v_body TEXT;
    v_media_count INTEGER;
    v_attachment_count INTEGER;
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

    v_clean_conv_title := NULLIF(
        regexp_replace(trim(COALESCE(v_conv_title, '')), '\s+', ' ', 'g'),
        ''
    );

    v_media_count := COALESCE(array_length(NEW.media_urls, 1), 0);
    v_attachment_count := CASE
        WHEN NEW.attachments IS NOT NULL AND jsonb_typeof(NEW.attachments) = 'array'
            THEN jsonb_array_length(NEW.attachments)
        ELSE 0
    END;

    IF v_conv_type = 'group' AND v_clean_conv_title IS NOT NULL THEN
        v_notif_title := v_actor_name || ' in ' || left(v_clean_conv_title, 44);
    ELSE
        v_notif_title := v_actor_name;
    END IF;

    IF NEW.content IS NOT NULL AND length(trim(NEW.content)) > 0 THEN
        v_body := left(regexp_replace(trim(NEW.content), '\s+', ' ', 'g'), 160);
    ELSIF NEW.shared_post_id IS NOT NULL THEN
        v_body := 'Shared a post';
    ELSIF v_media_count = 1 THEN
        v_body := 'Sent a photo';
    ELSIF v_media_count > 1 THEN
        v_body := 'Sent ' || v_media_count || ' photos';
    ELSIF v_attachment_count > 0 THEN
        v_body := 'Sent an attachment';
    ELSE
        v_body := 'Sent a message';
    END IF;

    v_payload := jsonb_build_object(
        'actor_name', v_actor_name,
        'actor_username', v_actor_username,
        'message_id', NEW.id,
        'conversation_type', COALESCE(v_conv_type, 'direct'),
        'conversation_title', v_clean_conv_title,
        'media_count', v_media_count,
        'attachment_count', v_attachment_count,
        'has_shared_post', (NEW.shared_post_id IS NOT NULL)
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
      AND COALESCE(np.messages_enabled, true) = true;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_dispatch_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_name TEXT;
    v_actor_username TEXT;
    v_prefix TEXT;
    v_clean_title TEXT;
    v_title TEXT;
    v_body TEXT;
    v_send_push BOOLEAN;
    v_payload JSONB;
BEGIN
    IF NEW.post_type IS DISTINCT FROM 'dispatch' THEN
        RETURN NEW;
    END IF;

    SELECT
        COALESCE(NULLIF(trim(display_name), ''), username, 'Someone'),
        username
    INTO v_actor_name, v_actor_username
    FROM public.profiles
    WHERE id = NEW.author_id;

    v_actor_name := COALESCE(v_actor_name, 'Someone');

    v_prefix := CASE NEW.guild
        WHEN 'octagram' THEN '[OCTAGRAM]'
        WHEN 'chameleon' THEN '[CHAMELEON]'
        WHEN 'blue_jays' THEN '[BLUE JAYS]'
        ELSE '[IMPULSE]'
    END;

    v_clean_title := regexp_replace(
        trim(COALESCE(NULLIF(trim(NEW.title), ''), 'Official Dispatch')),
        '\s+',
        ' ',
        'g'
    );

    v_title := v_prefix || ' ' || left(v_clean_title, 80);

    v_body := left(
        regexp_replace(
            trim(COALESCE(NULLIF(trim(NEW.content), ''), v_clean_title, 'New official dispatch posted.')),
            '\s+',
            ' ',
            'g'
        ),
        160
    );

    v_send_push := COALESCE(NEW.send_push, true);

    v_payload := jsonb_build_object(
        'actor_name', v_actor_name,
        'actor_username', v_actor_username,
        'post_title', v_clean_title,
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
