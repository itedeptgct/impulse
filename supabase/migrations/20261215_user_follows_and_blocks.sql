-- Migration: 20261215_user_follows_and_blocks.sql
-- Adds user blocking, user following, mutual follow cleanup on block,
-- and DM creation / messaging enforcement when users have blocked each other.

-- 1. User blocks table and policies
CREATE TABLE IF NOT EXISTS public.user_blocks (
    blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    blocked_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW()),
    PRIMARY KEY (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker_id
    ON public.user_blocks (blocker_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked_id
    ON public.user_blocks (blocked_id);

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own block relationships" ON public.user_blocks;
CREATE POLICY "Users can view own block relationships"
    ON public.user_blocks FOR SELECT
    TO authenticated
    USING (auth.uid() = blocker_id OR auth.uid() = blocked_id);

DROP POLICY IF EXISTS "Users can block other users" ON public.user_blocks;
CREATE POLICY "Users can block other users"
    ON public.user_blocks FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = blocker_id AND blocker_id <> blocked_id);

DROP POLICY IF EXISTS "Users can unblock users they blocked" ON public.user_blocks;
CREATE POLICY "Users can unblock users they blocked"
    ON public.user_blocks FOR DELETE
    TO authenticated
    USING (auth.uid() = blocker_id);

-- 2. Bidirectional block helper
CREATE OR REPLACE FUNCTION public.is_user_blocked_between(
    user_a UUID,
    user_b UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_blocks
        WHERE (blocker_id = user_a AND blocked_id = user_b)
           OR (blocker_id = user_b AND blocked_id = user_a)
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_user_blocked_between(UUID, UUID) TO authenticated;

-- 3. User follows table and policies
CREATE TABLE IF NOT EXISTS public.user_follows (
    follower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    following_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW()),
    PRIMARY KEY (follower_id, following_id),
    CHECK (follower_id <> following_id)
);

CREATE INDEX IF NOT EXISTS idx_user_follows_following_id
    ON public.user_follows (following_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_follows_follower_id
    ON public.user_follows (follower_id, created_at DESC);

ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Follow relationships are viewable by authenticated users" ON public.user_follows;
CREATE POLICY "Follow relationships are viewable by authenticated users"
    ON public.user_follows FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Users can follow non-blocked users" ON public.user_follows;
CREATE POLICY "Users can follow non-blocked users"
    ON public.user_follows FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = follower_id
        AND follower_id <> following_id
        AND NOT public.is_user_blocked_between(follower_id, following_id)
    );

DROP POLICY IF EXISTS "Users can unfollow or remove followers" ON public.user_follows;
CREATE POLICY "Users can unfollow or remove followers"
    ON public.user_follows FOR DELETE
    TO authenticated
    USING (auth.uid() = follower_id OR auth.uid() = following_id);

-- 4. Clean up follow links in both directions when a block is created
CREATE OR REPLACE FUNCTION public.handle_user_block_cleanup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    DELETE FROM public.user_follows
    WHERE (follower_id = NEW.blocker_id AND following_id = NEW.blocked_id)
       OR (follower_id = NEW.blocked_id AND following_id = NEW.blocker_id);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_block_cleanup ON public.user_blocks;
CREATE TRIGGER trg_user_block_cleanup
    AFTER INSERT ON public.user_blocks
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_user_block_cleanup();

-- 5. Enforce block rules on direct conversations and DM inserts
CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation(target_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    current_uid UUID;
    existing_conv_id UUID;
    new_conv_id UUID;
BEGIN
    current_uid := auth.uid();
    IF current_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;
    IF current_uid = target_user_id THEN
        RAISE EXCEPTION 'Cannot start conversation with yourself';
    END IF;
    IF public.is_user_blocked_between(current_uid, target_user_id) THEN
        RAISE EXCEPTION 'Cannot start a conversation with this user.';
    END IF;

    SELECT cp1.conversation_id INTO existing_conv_id
    FROM public.conversation_participants cp1
    JOIN public.conversation_participants cp2 ON cp1.conversation_id = cp2.conversation_id
    JOIN public.conversations c ON c.id = cp1.conversation_id
    WHERE c.type = 'direct'
      AND cp1.user_id = current_uid
      AND cp2.user_id = target_user_id
    LIMIT 1;

    IF existing_conv_id IS NOT NULL THEN
        RETURN existing_conv_id;
    END IF;

    INSERT INTO public.conversations (type, updated_at)
    VALUES ('direct', NOW())
    RETURNING id INTO new_conv_id;

    INSERT INTO public.conversation_participants (conversation_id, user_id, role, last_read_at)
    VALUES
        (new_conv_id, current_uid, 'member', NOW()),
        (new_conv_id, target_user_id, 'member', NOW());

    RETURN new_conv_id;
END;
$$;

DROP POLICY IF EXISTS "Users can insert messages into their conversations" ON public.messages;
CREATE POLICY "Users can insert messages into their conversations"
    ON public.messages FOR INSERT
    WITH CHECK (
        auth.uid() = sender_id
        AND EXISTS (
            SELECT 1 FROM public.conversation_participants
            WHERE conversation_participants.conversation_id = messages.conversation_id
              AND conversation_participants.user_id = auth.uid()
        )
        AND NOT EXISTS (
            SELECT 1
            FROM public.conversations c
            JOIN public.conversation_participants cp ON cp.conversation_id = c.id
            WHERE c.id = messages.conversation_id
              AND c.type = 'direct'
              AND cp.user_id <> auth.uid()
              AND public.is_user_blocked_between(auth.uid(), cp.user_id)
        )
    );
