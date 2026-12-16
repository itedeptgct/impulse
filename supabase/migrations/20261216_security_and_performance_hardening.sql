-- Security & performance hardening:
-- 1. Restrict comment_votes SELECT RLS to own votes (matching post_poll_votes)
-- 2. Add composite index on comment_votes(comment_id, vote) for fast aggregate trigger counts
-- 3. Ensure messages composite index (conversation_id, created_at DESC) exists
-- 4. Add RPC get_conversation_message_summaries to fetch latest message + unread count per conversation without scanning full message history

DROP POLICY IF EXISTS "Users can view comment votes" ON public.comment_votes;
DROP POLICY IF EXISTS "Users can view own comment votes" ON public.comment_votes;
CREATE POLICY "Users can view own comment votes"
    ON public.comment_votes FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_comment_votes_comment_id_vote
    ON public.comment_votes (comment_id, vote);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created_at_desc
    ON public.messages (conversation_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.get_conversation_message_summaries(
    p_conversation_ids UUID[]
)
RETURNS TABLE (
    conversation_id UUID,
    unread_count INT,
    last_message_id UUID,
    last_message_sender_id UUID,
    last_message_content TEXT,
    last_message_media_urls TEXT[],
    last_message_attachments JSONB,
    last_message_shared_post_id UUID,
    last_message_type TEXT,
    last_message_edited_at TIMESTAMPTZ,
    last_message_is_pinned BOOLEAN,
    last_message_pinned_by UUID,
    last_message_unsent_at TIMESTAMPTZ,
    last_message_created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF p_conversation_ids IS NULL OR cardinality(p_conversation_ids) = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        cp.conversation_id,
        COALESCE(unread.unread_count, 0)::INT AS unread_count,
        latest.id AS last_message_id,
        latest.sender_id AS last_message_sender_id,
        latest.content AS last_message_content,
        latest.media_urls AS last_message_media_urls,
        latest.attachments AS last_message_attachments,
        latest.shared_post_id AS last_message_shared_post_id,
        latest.message_type AS last_message_type,
        latest.edited_at AS last_message_edited_at,
        latest.is_pinned AS last_message_is_pinned,
        latest.pinned_by AS last_message_pinned_by,
        latest.unsent_at AS last_message_unsent_at,
        latest.created_at AS last_message_created_at
    FROM public.conversation_participants cp
    LEFT JOIN LATERAL (
        SELECT
            m.id,
            m.sender_id,
            m.content,
            m.media_urls,
            m.attachments,
            m.shared_post_id,
            m.message_type,
            m.edited_at,
            m.is_pinned,
            m.pinned_by,
            m.unsent_at,
            m.created_at
        FROM public.messages m
        WHERE m.conversation_id = cp.conversation_id
        ORDER BY m.created_at DESC
        LIMIT 1
    ) latest ON TRUE
    LEFT JOIN LATERAL (
        SELECT COUNT(*) AS unread_count
        FROM public.messages m
        WHERE m.conversation_id = cp.conversation_id
          AND m.sender_id <> v_uid
          AND m.unsent_at IS NULL
          AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
    ) unread ON TRUE
    WHERE cp.user_id = v_uid
      AND cp.conversation_id = ANY(p_conversation_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.get_conversation_message_summaries(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_conversation_message_summaries(UUID[]) TO authenticated;
