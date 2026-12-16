-- Migration: 20261214_special_mentions.sql
-- Adds reserved-username protection and server-side notification support for
-- @everyone, @octagram, @chameleon, and @bluejays across posts, comments,
-- dispatches, and group chats.

CREATE OR REPLACE FUNCTION public.guard_reserved_usernames()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF (TG_OP = 'INSERT' OR NEW.username IS DISTINCT FROM OLD.username)
       AND lower(trim(COALESCE(NEW.username, ''))) IN (
           'everyone',
           'octagram',
           'chameleon',
           'bluejays',
           'blue_jays'
       ) THEN
        RAISE EXCEPTION 'Username is reserved for a special mention.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_reserved_usernames ON public.profiles;
CREATE TRIGGER trg_guard_reserved_usernames
    BEFORE INSERT OR UPDATE OF username ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_reserved_usernames();

CREATE OR REPLACE FUNCTION public.handle_comment_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_name TEXT;
    v_actor_username TEXT;
    v_actor_role TEXT;
    v_actor_guild TEXT;
    v_post_author_id UUID;
    v_post_title TEXT;
    v_post_visibility TEXT;
    v_post_guild TEXT;
    v_parent_author_id UUID;
    v_preview TEXT;
    v_short_post_title TEXT;
    v_payload JSONB;
    v_handles TEXT[];
    v_can_everyone BOOLEAN;
    v_allowed_guilds TEXT[];
    v_has_everyone BOOLEAN;
    v_target_guilds TEXT[];
BEGIN
    SELECT
        COALESCE(NULLIF(trim(display_name), ''), username, 'Someone'),
        username,
        role,
        guild
    INTO v_actor_name, v_actor_username, v_actor_role, v_actor_guild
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

    -- 3) @mention and special mention notifications (dedup per recipient by priority: user > house > everyone)
    SELECT COALESCE(array_agg(DISTINCT lower(m[1])), ARRAY[]::TEXT[])
    INTO v_handles
    FROM regexp_matches(
        COALESCE(NEW.content, ''),
        '(?:^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{2,20})(?=[^A-Za-z0-9_]|$)',
        'g'
    ) AS m;

    IF COALESCE(array_length(v_handles, 1), 0) = 0 THEN
        RETURN NEW;
    END IF;

    v_can_everyone :=
        (v_actor_role IN ('admin', 'mod'))
        OR (
            v_actor_role = 'house_mod'
            AND v_post_visibility = 'house'
            AND v_post_guild IS NOT NULL
            AND v_actor_guild = v_post_guild
        );

    IF v_actor_role IN ('admin', 'mod') THEN
        v_allowed_guilds := ARRAY['octagram', 'chameleon', 'blue_jays'];
    ELSIF v_actor_role = 'house_mod' AND v_actor_guild IS NOT NULL THEN
        v_allowed_guilds := ARRAY[v_actor_guild];
    ELSE
        v_allowed_guilds := ARRAY[]::TEXT[];
    END IF;

    v_has_everyone := v_can_everyone AND ('everyone' = ANY(v_handles));

    SELECT COALESCE(array_agg(mapped.guild_id), ARRAY[]::TEXT[])
    INTO v_target_guilds
    FROM (
        SELECT CASE h
            WHEN 'octagram' THEN 'octagram'
            WHEN 'chameleon' THEN 'chameleon'
            WHEN 'bluejays' THEN 'blue_jays'
            ELSE NULL
        END AS guild_id
        FROM unnest(v_handles) AS h
    ) AS mapped
    WHERE mapped.guild_id IS NOT NULL
      AND mapped.guild_id = ANY(v_allowed_guilds);

    WITH candidate_mentions AS (
        SELECT
            p.id AS recipient_id,
            1 AS priority,
            v_actor_name || ' mentioned you in a comment' AS title,
            'user'::TEXT AS mention_kind,
            NULL::TEXT AS mention_target
        FROM public.profiles p
        LEFT JOIN public.notification_preferences np ON np.user_id = p.id
        WHERE lower(p.username) = ANY(v_handles)
          AND p.id <> NEW.author_id
          AND (v_parent_author_id IS NULL OR p.id <> v_parent_author_id)
          AND (v_post_author_id IS NULL OR p.id <> v_post_author_id)
          AND COALESCE(np.mentions_enabled, true) = true
          AND (
              v_post_visibility <> 'house'
              OR v_post_guild IS NULL
              OR p.guild = v_post_guild
              OR p.role IN ('admin', 'mod')
          )

        UNION ALL

        SELECT
            p.id AS recipient_id,
            2 AS priority,
            v_actor_name || ' mentioned @' || (
                CASE p.guild
                    WHEN 'blue_jays' THEN 'bluejays'
                    ELSE p.guild
                END
            ) || ' in a comment' AS title,
            'house'::TEXT AS mention_kind,
            CASE p.guild
                WHEN 'blue_jays' THEN 'bluejays'
                ELSE p.guild
            END AS mention_target
        FROM public.profiles p
        LEFT JOIN public.notification_preferences np ON np.user_id = p.id
        WHERE COALESCE(array_length(v_target_guilds, 1), 0) > 0
          AND p.guild = ANY(v_target_guilds)
          AND p.id <> NEW.author_id
          AND (v_parent_author_id IS NULL OR p.id <> v_parent_author_id)
          AND (v_post_author_id IS NULL OR p.id <> v_post_author_id)
          AND COALESCE(np.mentions_enabled, true) = true
          AND (
              v_post_visibility <> 'house'
              OR v_post_guild IS NULL
              OR p.guild = v_post_guild
              OR p.role IN ('admin', 'mod')
          )

        UNION ALL

        SELECT
            p.id AS recipient_id,
            3 AS priority,
            v_actor_name || ' mentioned @everyone in a comment' AS title,
            'everyone'::TEXT AS mention_kind,
            'everyone'::TEXT AS mention_target
        FROM public.profiles p
        LEFT JOIN public.notification_preferences np ON np.user_id = p.id
        WHERE v_has_everyone
          AND p.id <> NEW.author_id
          AND (v_parent_author_id IS NULL OR p.id <> v_parent_author_id)
          AND (v_post_author_id IS NULL OR p.id <> v_post_author_id)
          AND COALESCE(np.mentions_enabled, true) = true
          AND (
              v_post_visibility <> 'house'
              OR v_post_guild IS NULL
              OR p.guild = v_post_guild
              OR p.role IN ('admin', 'mod')
          )
    ),
    deduped_mentions AS (
        SELECT DISTINCT ON (cm.recipient_id)
            cm.recipient_id,
            cm.title,
            cm.mention_kind,
            cm.mention_target
        FROM candidate_mentions cm
        ORDER BY cm.recipient_id, cm.priority ASC
    )
    INSERT INTO public.notifications (
        recipient_id, actor_id, type, title, body, post_id, comment_id, data
    )
    SELECT
        dm.recipient_id,
        NEW.author_id,
        'mention',
        dm.title,
        COALESCE(NULLIF(v_preview, ''), 'Tap to view where you were mentioned.'),
        NEW.post_id,
        NEW.id,
        v_payload || jsonb_strip_nulls(
            jsonb_build_object(
                'mention_kind', dm.mention_kind,
                'mention_target', dm.mention_target
            )
        )
    FROM deduped_mentions dm;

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
    v_actor_role TEXT;
    v_actor_guild TEXT;
    v_preview TEXT;
    v_payload JSONB;
    v_handles TEXT[];
    v_can_everyone BOOLEAN;
    v_allowed_guilds TEXT[];
    v_has_everyone BOOLEAN;
    v_target_guilds TEXT[];
BEGIN
    SELECT
        COALESCE(NULLIF(trim(display_name), ''), username, 'Someone'),
        username,
        role,
        guild
    INTO v_actor_name, v_actor_username, v_actor_role, v_actor_guild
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

    SELECT COALESCE(array_agg(DISTINCT lower(m[1])), ARRAY[]::TEXT[])
    INTO v_handles
    FROM regexp_matches(
        COALESCE(NEW.title, '') || ' ' || COALESCE(NEW.content, ''),
        '(?:^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{2,20})(?=[^A-Za-z0-9_]|$)',
        'g'
    ) AS m;

    IF COALESCE(array_length(v_handles, 1), 0) = 0 THEN
        RETURN NEW;
    END IF;

    v_can_everyone :=
        (v_actor_role IN ('admin', 'mod'))
        OR (
            v_actor_role = 'house_mod'
            AND NEW.visibility = 'house'
            AND NEW.guild IS NOT NULL
            AND v_actor_guild = NEW.guild
        );

    IF v_actor_role IN ('admin', 'mod') THEN
        v_allowed_guilds := ARRAY['octagram', 'chameleon', 'blue_jays'];
    ELSIF v_actor_role = 'house_mod' AND v_actor_guild IS NOT NULL THEN
        v_allowed_guilds := ARRAY[v_actor_guild];
    ELSE
        v_allowed_guilds := ARRAY[]::TEXT[];
    END IF;

    -- Dispatches already broadcast via handle_dispatch_notifications(); avoid duplicate house/everyone alerts
    IF NEW.post_type = 'dispatch' THEN
        v_can_everyone := false;
        IF NEW.guild IS NULL THEN
            v_allowed_guilds := ARRAY[]::TEXT[];
        ELSE
            v_allowed_guilds := array_remove(v_allowed_guilds, NEW.guild);
        END IF;
    END IF;

    v_has_everyone := v_can_everyone AND ('everyone' = ANY(v_handles));

    SELECT COALESCE(array_agg(mapped.guild_id), ARRAY[]::TEXT[])
    INTO v_target_guilds
    FROM (
        SELECT CASE h
            WHEN 'octagram' THEN 'octagram'
            WHEN 'chameleon' THEN 'chameleon'
            WHEN 'bluejays' THEN 'blue_jays'
            ELSE NULL
        END AS guild_id
        FROM unnest(v_handles) AS h
    ) AS mapped
    WHERE mapped.guild_id IS NOT NULL
      AND mapped.guild_id = ANY(v_allowed_guilds);

    WITH candidate_mentions AS (
        SELECT
            p.id AS recipient_id,
            1 AS priority,
            v_actor_name || ' mentioned you in a post' AS title,
            'user'::TEXT AS mention_kind,
            NULL::TEXT AS mention_target
        FROM public.profiles p
        LEFT JOIN public.notification_preferences np ON np.user_id = p.id
        WHERE lower(p.username) = ANY(v_handles)
          AND p.id <> NEW.author_id
          AND COALESCE(np.mentions_enabled, true) = true
          AND (
              NEW.visibility <> 'house'
              OR NEW.guild IS NULL
              OR p.guild = NEW.guild
              OR p.role IN ('admin', 'mod')
          )

        UNION ALL

        SELECT
            p.id AS recipient_id,
            2 AS priority,
            v_actor_name || ' mentioned @' || (
                CASE p.guild
                    WHEN 'blue_jays' THEN 'bluejays'
                    ELSE p.guild
                END
            ) || ' in a post' AS title,
            'house'::TEXT AS mention_kind,
            CASE p.guild
                WHEN 'blue_jays' THEN 'bluejays'
                ELSE p.guild
            END AS mention_target
        FROM public.profiles p
        LEFT JOIN public.notification_preferences np ON np.user_id = p.id
        WHERE COALESCE(array_length(v_target_guilds, 1), 0) > 0
          AND p.guild = ANY(v_target_guilds)
          AND p.id <> NEW.author_id
          AND COALESCE(np.mentions_enabled, true) = true
          AND (
              NEW.visibility <> 'house'
              OR NEW.guild IS NULL
              OR p.guild = NEW.guild
              OR p.role IN ('admin', 'mod')
          )

        UNION ALL

        SELECT
            p.id AS recipient_id,
            3 AS priority,
            v_actor_name || ' mentioned @everyone in a post' AS title,
            'everyone'::TEXT AS mention_kind,
            'everyone'::TEXT AS mention_target
        FROM public.profiles p
        LEFT JOIN public.notification_preferences np ON np.user_id = p.id
        WHERE v_has_everyone
          AND p.id <> NEW.author_id
          AND COALESCE(np.mentions_enabled, true) = true
          AND (
              NEW.visibility <> 'house'
              OR NEW.guild IS NULL
              OR p.guild = NEW.guild
              OR p.role IN ('admin', 'mod')
          )
    ),
    deduped_mentions AS (
        SELECT DISTINCT ON (cm.recipient_id)
            cm.recipient_id,
            cm.title,
            cm.mention_kind,
            cm.mention_target
        FROM candidate_mentions cm
        ORDER BY cm.recipient_id, cm.priority ASC
    )
    INSERT INTO public.notifications (
        recipient_id, actor_id, type, title, body, post_id, data
    )
    SELECT
        dm.recipient_id,
        NEW.author_id,
        'mention',
        dm.title,
        COALESCE(NULLIF(v_preview, ''), 'Tap to view where you were mentioned.'),
        NEW.id,
        v_payload || jsonb_strip_nulls(
            jsonb_build_object(
                'mention_kind', dm.mention_kind,
                'mention_target', dm.mention_target
            )
        )
    FROM deduped_mentions dm;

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

    IF v_conv_type = 'group' THEN
        WITH extracted_handles AS (
            SELECT COALESCE(array_agg(DISTINCT lower(m[1])), ARRAY[]::TEXT[]) AS handles
            FROM regexp_matches(
                COALESCE(NEW.content, ''),
                '(?:^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{2,20})(?=[^A-Za-z0-9_]|$)',
                'g'
            ) AS m
        ),
        participant_matches AS (
            SELECT
                cp.user_id,
                COALESCE(np.mentions_enabled, true) AS mentions_enabled,
                COALESCE(np.messages_enabled, true) AS messages_enabled,
                CASE
                    WHEN lower(p.username) = ANY(eh.handles) THEN 'user'
                    WHEN (
                        (p.guild = 'octagram' AND 'octagram' = ANY(eh.handles))
                        OR (p.guild = 'chameleon' AND 'chameleon' = ANY(eh.handles))
                        OR (p.guild = 'blue_jays' AND 'bluejays' = ANY(eh.handles))
                    ) THEN 'house'
                    WHEN 'everyone' = ANY(eh.handles) THEN 'everyone'
                    ELSE NULL
                END AS mention_kind,
                CASE
                    WHEN lower(p.username) = ANY(eh.handles) THEN NULL
                    WHEN p.guild = 'octagram' AND 'octagram' = ANY(eh.handles) THEN 'octagram'
                    WHEN p.guild = 'chameleon' AND 'chameleon' = ANY(eh.handles) THEN 'chameleon'
                    WHEN p.guild = 'blue_jays' AND 'bluejays' = ANY(eh.handles) THEN 'bluejays'
                    WHEN 'everyone' = ANY(eh.handles) THEN 'everyone'
                    ELSE NULL
                END AS mention_target
            FROM public.conversation_participants cp
            JOIN public.profiles p ON p.id = cp.user_id
            LEFT JOIN public.notification_preferences np ON np.user_id = cp.user_id
            CROSS JOIN extracted_handles eh
            WHERE cp.conversation_id = NEW.conversation_id
              AND cp.user_id <> NEW.sender_id
        )
        INSERT INTO public.notifications (
            recipient_id, actor_id, type, title, body, conversation_id, data
        )
        SELECT
            pm.user_id,
            NEW.sender_id,
            CASE
                WHEN pm.mention_kind IS NOT NULL AND pm.mentions_enabled THEN 'mention'
                ELSE 'message'
            END,
            CASE
                WHEN pm.mention_kind IS NOT NULL AND pm.mentions_enabled THEN
                    v_actor_name || ' mentioned ' ||
                    CASE pm.mention_kind
                        WHEN 'everyone' THEN '@everyone'
                        WHEN 'house' THEN '@' || pm.mention_target
                        ELSE 'you'
                    END ||
                    ' in ' || COALESCE(left(v_clean_conv_title, 44), 'a group chat')
                ELSE v_notif_title
            END,
            v_body,
            NEW.conversation_id,
            CASE
                WHEN pm.mention_kind IS NOT NULL AND pm.mentions_enabled THEN
                    v_payload || jsonb_strip_nulls(
                        jsonb_build_object(
                            'mention_source', 'message',
                            'mention_kind', pm.mention_kind,
                            'mention_target', pm.mention_target
                        )
                    )
                ELSE v_payload
            END
        FROM participant_matches pm
        WHERE (pm.mention_kind IS NOT NULL AND pm.mentions_enabled)
           OR (
               (pm.mention_kind IS NULL OR NOT pm.mentions_enabled)
               AND pm.messages_enabled
           );
    ELSE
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
    END IF;

    RETURN NEW;
END;
$$;
