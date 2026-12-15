-- Migration: 20261215_post_polls.sql
-- Adds polls for posts and dispatches, supporting custom choices toggle and single-choice voting.

-- 1. Post polls table and policies
CREATE TABLE IF NOT EXISTS public.post_polls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL UNIQUE REFERENCES public.posts(id) ON DELETE CASCADE,
    allow_custom_choices BOOLEAN NOT NULL DEFAULT false,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

ALTER TABLE public.post_polls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Post polls are viewable for accessible posts" ON public.post_polls;
CREATE POLICY "Post polls are viewable for accessible posts"
    ON public.post_polls FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.posts
            WHERE posts.id = post_polls.post_id
        )
    );

DROP POLICY IF EXISTS "Post authors can create polls" ON public.post_polls;
CREATE POLICY "Post authors can create polls"
    ON public.post_polls FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.posts
            WHERE posts.id = post_polls.post_id
              AND posts.author_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Post authors and mods can update polls" ON public.post_polls;
CREATE POLICY "Post authors and mods can update polls"
    ON public.post_polls FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.posts
            WHERE posts.id = post_polls.post_id
              AND posts.author_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.posts
            WHERE posts.id = post_polls.post_id
              AND posts.author_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

DROP POLICY IF EXISTS "Post authors and mods can delete polls" ON public.post_polls;
CREATE POLICY "Post authors and mods can delete polls"
    ON public.post_polls FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.posts
            WHERE posts.id = post_polls.post_id
              AND posts.author_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

-- 2. Poll options table, indexes, limit trigger, and policies
CREATE TABLE IF NOT EXISTS public.post_poll_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id UUID NOT NULL REFERENCES public.post_polls(id) ON DELETE CASCADE,
    label TEXT NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 80),
    position INT NOT NULL DEFAULT 0,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    is_custom BOOLEAN NOT NULL DEFAULT false,
    votes_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_post_poll_options_poll_id
    ON public.post_poll_options(poll_id, position, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_post_poll_options_unique_label
    ON public.post_poll_options(poll_id, lower(trim(label)));

CREATE OR REPLACE FUNCTION public.enforce_poll_option_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_count INT;
BEGIN
    SELECT COUNT(*) INTO v_count
    FROM public.post_poll_options
    WHERE poll_id = NEW.poll_id;

    IF v_count >= 20 THEN
        RAISE EXCEPTION 'Poll has reached the maximum of 20 choices.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_poll_option_limit ON public.post_poll_options;
CREATE TRIGGER trg_enforce_poll_option_limit
    BEFORE INSERT ON public.post_poll_options
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_poll_option_limit();

ALTER TABLE public.post_poll_options ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Poll options are viewable for accessible polls" ON public.post_poll_options;
CREATE POLICY "Poll options are viewable for accessible polls"
    ON public.post_poll_options FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.post_polls
            WHERE post_polls.id = post_poll_options.poll_id
        )
    );

DROP POLICY IF EXISTS "Authors and voters can add poll options" ON public.post_poll_options;
CREATE POLICY "Authors and voters can add poll options"
    ON public.post_poll_options FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.post_polls pp
            JOIN public.posts po ON po.id = pp.post_id
            WHERE pp.id = post_poll_options.poll_id
              AND (
                  po.author_id = auth.uid()
                  OR (
                      pp.allow_custom_choices = true
                      AND (pp.expires_at IS NULL OR pp.expires_at > NOW())
                      AND post_poll_options.is_custom = true
                      AND post_poll_options.created_by = auth.uid()
                  )
              )
        )
    );

DROP POLICY IF EXISTS "Authors, creators, and mods can delete poll options" ON public.post_poll_options;
CREATE POLICY "Authors, creators, and mods can delete poll options"
    ON public.post_poll_options FOR DELETE
    TO authenticated
    USING (
        created_by = auth.uid()
        OR EXISTS (
            SELECT 1
            FROM public.post_polls pp
            JOIN public.posts po ON po.id = pp.post_id
            WHERE pp.id = post_poll_options.poll_id
              AND po.author_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

-- 3. Poll votes table, index, RLS policies, and count sync trigger
CREATE TABLE IF NOT EXISTS public.post_poll_votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id UUID NOT NULL REFERENCES public.post_polls(id) ON DELETE CASCADE,
    option_id UUID NOT NULL REFERENCES public.post_poll_options(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE (poll_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_post_poll_votes_option_id
    ON public.post_poll_votes(option_id);

ALTER TABLE public.post_poll_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own poll votes" ON public.post_poll_votes;
CREATE POLICY "Users can view own poll votes"
    ON public.post_poll_votes FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own poll vote" ON public.post_poll_votes;
CREATE POLICY "Users can insert own poll vote"
    ON public.post_poll_votes FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1
            FROM public.post_polls pp
            JOIN public.post_poll_options o ON o.poll_id = pp.id
            WHERE pp.id = post_poll_votes.poll_id
              AND o.id = post_poll_votes.option_id
              AND (pp.expires_at IS NULL OR pp.expires_at > NOW())
        )
    );

DROP POLICY IF EXISTS "Users can update own poll vote" ON public.post_poll_votes;
CREATE POLICY "Users can update own poll vote"
    ON public.post_poll_votes FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
            SELECT 1
            FROM public.post_polls pp
            JOIN public.post_poll_options o ON o.poll_id = pp.id
            WHERE pp.id = post_poll_votes.poll_id
              AND o.id = post_poll_votes.option_id
              AND (pp.expires_at IS NULL OR pp.expires_at > NOW())
        )
    );

DROP POLICY IF EXISTS "Users can delete own poll vote" ON public.post_poll_votes;
CREATE POLICY "Users can delete own poll vote"
    ON public.post_poll_votes FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.handle_post_poll_vote_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE public.post_poll_options
        SET votes_count = COALESCE((
            SELECT COUNT(*) FROM public.post_poll_votes WHERE option_id = OLD.option_id
        ), 0)
        WHERE id = OLD.option_id;
        RETURN OLD;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.option_id IS DISTINCT FROM NEW.option_id THEN
            UPDATE public.post_poll_options
            SET votes_count = COALESCE((
                SELECT COUNT(*) FROM public.post_poll_votes WHERE option_id = OLD.option_id
            ), 0)
            WHERE id = OLD.option_id;
        END IF;
        UPDATE public.post_poll_options
        SET votes_count = COALESCE((
            SELECT COUNT(*) FROM public.post_poll_votes WHERE option_id = NEW.option_id
        ), 0)
        WHERE id = NEW.option_id;
        RETURN NEW;
    ELSE
        UPDATE public.post_poll_options
        SET votes_count = COALESCE((
            SELECT COUNT(*) FROM public.post_poll_votes WHERE option_id = NEW.option_id
        ), 0)
        WHERE id = NEW.option_id;
        RETURN NEW;
    END IF;
END;
$$;

DROP TRIGGER IF EXISTS on_post_poll_vote_change ON public.post_poll_votes;
CREATE TRIGGER on_post_poll_vote_change
    AFTER INSERT OR UPDATE OR DELETE ON public.post_poll_votes
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_post_poll_vote_change();
