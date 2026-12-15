-- Migration: 20261215_comment_votes_and_media.sql
-- Adds comment media attachment column and comment upvoting/downvoting with vote counts and author karma sync.

-- 1. Add media and vote count columns to comments
ALTER TABLE public.comments
    ADD COLUMN IF NOT EXISTS image_url TEXT;

ALTER TABLE public.comments
    ADD COLUMN IF NOT EXISTS upvotes_count INT NOT NULL DEFAULT 0;

ALTER TABLE public.comments
    ADD COLUMN IF NOT EXISTS downvotes_count INT NOT NULL DEFAULT 0;

-- 2. Comment votes table, index, and RLS policies
CREATE TABLE IF NOT EXISTS public.comment_votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    comment_id UUID NOT NULL REFERENCES public.comments(id) ON DELETE CASCADE,
    vote INT NOT NULL CHECK (vote IN (-1, 1)),
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE (user_id, comment_id)
);

CREATE INDEX IF NOT EXISTS idx_comment_votes_comment_id
    ON public.comment_votes(comment_id);

ALTER TABLE public.comment_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view comment votes" ON public.comment_votes;
CREATE POLICY "Users can view comment votes"
    ON public.comment_votes FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Users can cast or change own comment vote" ON public.comment_votes;
CREATE POLICY "Users can cast or change own comment vote"
    ON public.comment_votes FOR ALL
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- 3. Keep upvotes_count / downvotes_count on comments in sync
CREATE OR REPLACE FUNCTION public.handle_comment_vote_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE public.comments
        SET upvotes_count = COALESCE((SELECT COUNT(*) FROM public.comment_votes WHERE comment_id = OLD.comment_id AND vote = 1), 0),
            downvotes_count = COALESCE((SELECT COUNT(*) FROM public.comment_votes WHERE comment_id = OLD.comment_id AND vote = -1), 0)
        WHERE id = OLD.comment_id;
        RETURN OLD;
    ELSE
        UPDATE public.comments
        SET upvotes_count = COALESCE((SELECT COUNT(*) FROM public.comment_votes WHERE comment_id = NEW.comment_id AND vote = 1), 0),
            downvotes_count = COALESCE((SELECT COUNT(*) FROM public.comment_votes WHERE comment_id = NEW.comment_id AND vote = -1), 0)
        WHERE id = NEW.comment_id;
        RETURN NEW;
    END IF;
END;
$$;

DROP TRIGGER IF EXISTS on_comment_vote_change ON public.comment_votes;
CREATE TRIGGER on_comment_vote_change
    AFTER INSERT OR UPDATE OR DELETE ON public.comment_votes
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_comment_vote_change();

-- 4. Keep author karma in sync with comment votes atomically
CREATE OR REPLACE FUNCTION public.sync_author_karma_from_comment_vote()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_author_id UUID;
    v_old_author_id UUID;
    v_delta INT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT author_id INTO v_author_id
        FROM public.comments
        WHERE id = NEW.comment_id;

        IF v_author_id IS NOT NULL AND NEW.user_id <> v_author_id THEN
            UPDATE public.profiles
            SET karma = COALESCE(karma, 0) + NEW.vote
            WHERE id = v_author_id;
        END IF;
        RETURN NEW;

    ELSIF TG_OP = 'DELETE' THEN
        SELECT author_id INTO v_author_id
        FROM public.comments
        WHERE id = OLD.comment_id;

        IF v_author_id IS NOT NULL AND OLD.user_id <> v_author_id THEN
            UPDATE public.profiles
            SET karma = COALESCE(karma, 0) - OLD.vote
            WHERE id = v_author_id;
        END IF;
        RETURN OLD;

    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.comment_id = OLD.comment_id THEN
            SELECT author_id INTO v_author_id
            FROM public.comments
            WHERE id = NEW.comment_id;

            IF v_author_id IS NOT NULL AND NEW.user_id <> v_author_id THEN
                v_delta := NEW.vote - OLD.vote;
                IF v_delta <> 0 THEN
                    UPDATE public.profiles
                    SET karma = COALESCE(karma, 0) + v_delta
                    WHERE id = v_author_id;
                END IF;
            END IF;
        ELSE
            SELECT author_id INTO v_old_author_id
            FROM public.comments
            WHERE id = OLD.comment_id;

            IF v_old_author_id IS NOT NULL AND OLD.user_id <> v_old_author_id THEN
                UPDATE public.profiles
                SET karma = COALESCE(karma, 0) - OLD.vote
                WHERE id = v_old_author_id;
            END IF;

            SELECT author_id INTO v_author_id
            FROM public.comments
            WHERE id = NEW.comment_id;

            IF v_author_id IS NOT NULL AND NEW.user_id <> v_author_id THEN
                UPDATE public.profiles
                SET karma = COALESCE(karma, 0) + NEW.vote
                WHERE id = v_author_id;
            END IF;
        END IF;
        RETURN NEW;
    END IF;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_author_karma_from_comment_vote ON public.comment_votes;
CREATE TRIGGER trg_sync_author_karma_from_comment_vote
    AFTER INSERT OR UPDATE OR DELETE ON public.comment_votes
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_author_karma_from_comment_vote();
