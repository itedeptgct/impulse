CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Profile table and policies
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'house_mod', 'mod', 'admin')),
    account_type TEXT NOT NULL DEFAULT 'student' CHECK (account_type IN ('student', 'instructor')),
    guild TEXT CHECK (guild IN ('octagram', 'chameleon', 'blue_jays')),
    course TEXT CHECK (course IN ('BSIT', 'BSCS')),
    year_level INT CHECK (year_level BETWEEN 1 AND 5),
    bio TEXT,
    avatar_url TEXT,
    banner_url TEXT,
    social_links JSONB NOT NULL DEFAULT '{}'::jsonb,
    karma INTEGER NOT NULL DEFAULT 0,
    restricted_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    CONSTRAINT username_min_length CHECK (char_length(TRIM(username)) >= 2),
    CONSTRAINT profiles_username_length_chk CHECK (char_length(username) <= 20),
    CONSTRAINT display_name_min_length CHECK (char_length(TRIM(display_name)) >= 2),
    CONSTRAINT profiles_social_links_object_chk CHECK (jsonb_typeof(social_links) = 'object')
);

CREATE TABLE IF NOT EXISTS public.private_profiles (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    first_name TEXT,
    last_name TEXT,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

ALTER TABLE public.private_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can select own private profile"
    ON public.private_profiles FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own private profile"
    ON public.private_profiles FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own private profile"
    ON public.private_profiles FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins and mods can select all private profiles"
    ON public.private_profiles FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "Admins can insert private profiles"
    ON public.private_profiles FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

CREATE POLICY "Admins can update private profiles"
    ON public.private_profiles FOR UPDATE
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

CREATE OR REPLACE FUNCTION public.guard_private_profile_names()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
BEGIN
    v_caller_id := auth.uid();

    IF v_caller_id IS NULL OR pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    SELECT role
    INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_caller_role = 'admin' THEN
        RETURN NEW;
    END IF;

    IF (
        NEW.first_name IS DISTINCT FROM OLD.first_name
        OR NEW.last_name IS DISTINCT FROM OLD.last_name
    ) AND EXISTS (
        SELECT 1
        FROM public.id_verifications
        WHERE user_id = OLD.user_id
          AND status = 'approved'
    ) THEN
        RAISE EXCEPTION 'Verified legal name cannot be changed; contact an administrator.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_private_profile_names ON public.private_profiles;
CREATE TRIGGER trg_guard_private_profile_names
    BEFORE UPDATE ON public.private_profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_private_profile_names();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public profiles are viewable by authenticated users"
    ON public.profiles FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Users can insert their own profile"
    ON public.profiles FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update their own profile"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (auth.uid() = id);

CREATE POLICY "Admins can update profiles"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin')
    WITH CHECK ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin');

CREATE POLICY "Mods can update user restrictions"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND (
                  p.role = 'mod'
                  OR (
                      p.role = 'house_mod'
                      AND p.guild IS NOT NULL
                      AND p.guild = public.profiles.guild
                  )
              )
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND (
                  p.role = 'mod'
                  OR (
                      p.role = 'house_mod'
                      AND p.guild IS NOT NULL
                      AND p.guild = public.profiles.guild
                  )
              )
        )
    );

CREATE OR REPLACE FUNCTION public.guard_profile_moderation_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_caller_guild TEXT;
BEGIN
    v_caller_id := auth.uid();

    -- Allow direct database/service-role updates and nested trigger updates (e.g. karma sync, verification promotion)
    IF v_caller_id IS NULL OR pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    SELECT role, guild
    INTO v_caller_role, v_caller_guild
    FROM public.profiles
    WHERE id = v_caller_id;

    IF NEW.restricted_until IS DISTINCT FROM OLD.restricted_until THEN
        IF v_caller_role = 'admin' THEN
            NULL;
        ELSIF v_caller_role = 'mod' THEN
            IF OLD.id = v_caller_id OR OLD.role = 'admin' THEN
                RAISE EXCEPTION 'Moderators cannot modify their own restriction or restrict admins'
                    USING ERRCODE = '42501';
            END IF;
        ELSIF v_caller_role = 'house_mod' THEN
            IF OLD.id = v_caller_id
               OR v_caller_guild IS NULL
               OR v_caller_guild IS DISTINCT FROM OLD.guild
               OR OLD.role IN ('admin', 'mod') THEN
                RAISE EXCEPTION 'House moderators can only restrict non-staff members in their own guild'
                    USING ERRCODE = '42501';
            END IF;
        ELSE
            RAISE EXCEPTION 'Only authorized moderation staff can update restriction status'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF v_caller_role IS DISTINCT FROM 'admin' THEN
        IF NEW.role IS DISTINCT FROM OLD.role THEN
            RAISE EXCEPTION 'Only admins can update user roles'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
            RAISE EXCEPTION 'Only admins can update account types'
                USING ERRCODE = '42501';
        END IF;

        IF v_caller_id <> OLD.id AND (
            NEW.username IS DISTINCT FROM OLD.username OR
            NEW.display_name IS DISTINCT FROM OLD.display_name OR
            NEW.guild IS DISTINCT FROM OLD.guild OR
            NEW.course IS DISTINCT FROM OLD.course OR
            NEW.year_level IS DISTINCT FROM OLD.year_level OR
            NEW.account_type IS DISTINCT FROM OLD.account_type OR
            NEW.bio IS DISTINCT FROM OLD.bio OR
            NEW.avatar_url IS DISTINCT FROM OLD.avatar_url OR
            NEW.banner_url IS DISTINCT FROM OLD.banner_url OR
            NEW.social_links IS DISTINCT FROM OLD.social_links OR
            NEW.karma IS DISTINCT FROM OLD.karma OR
            NEW.show_active_status IS DISTINCT FROM OLD.show_active_status OR
            NEW.last_seen_at IS DISTINCT FROM OLD.last_seen_at OR
            NEW.expo_push_token IS DISTINCT FROM OLD.expo_push_token
        ) THEN
            RAISE EXCEPTION 'Moderators can only update restriction status on other users'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_moderation_fields ON public.profiles;
CREATE TRIGGER trg_guard_profile_moderation_fields
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_profile_moderation_fields();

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

CREATE OR REPLACE FUNCTION public.auto_confirm_user_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    NEW.email_confirmed_at := COALESCE(NEW.email_confirmed_at, TIMEZONE('utc'::text, NOW()));
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_before_insert ON auth.users;
CREATE TRIGGER on_auth_user_before_insert
    BEFORE INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.auto_confirm_user_email();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    raw_username TEXT;
    raw_display_name TEXT;
    raw_first_name TEXT;
    raw_last_name TEXT;
    fallback_username TEXT;
BEGIN
    fallback_username := 'member_' || substr(replace(NEW.id::text, '-', ''), 1, 8);
    raw_username := lower(trim(COALESCE(
        NEW.raw_user_meta_data->>'username',
        split_part(COALESCE(NEW.email, ''), '@', 1),
        ''
    )));
    IF char_length(raw_username) < 2 OR EXISTS (SELECT 1 FROM public.profiles WHERE username = raw_username) THEN
        raw_username := fallback_username;
    END IF;

    raw_display_name := trim(COALESCE(
        NEW.raw_user_meta_data->>'display_name',
        NEW.raw_user_meta_data->>'username',
        split_part(COALESCE(NEW.email, ''), '@', 1),
        'Member'
    ));
    IF char_length(raw_display_name) < 2 THEN
        raw_display_name := 'Member';
    END IF;

    raw_first_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'first_name', '')), '');
    raw_last_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'last_name', '')), '');

    INSERT INTO public.profiles (id, username, display_name)
    VALUES (NEW.id, raw_username, raw_display_name)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.private_profiles (user_id, email, first_name, last_name)
    VALUES (NEW.id, COALESCE(NEW.email, ''), raw_first_name, raw_last_name)
    ON CONFLICT (user_id) DO UPDATE
        SET email = COALESCE(NULLIF(EXCLUDED.email, ''), public.private_profiles.email),
            first_name = COALESCE(public.private_profiles.first_name, EXCLUDED.first_name),
            last_name = COALESCE(public.private_profiles.last_name, EXCLUDED.last_name);

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    current_user_id UUID;
BEGIN
    current_user_id := auth.uid();
    IF current_user_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    -- Delete public profile (cascades posts, comments, votes, verifications, private_profiles)
    DELETE FROM public.profiles WHERE id = current_user_id;

    -- Delete auth user
    DELETE FROM auth.users WHERE id = current_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.sync_private_profile_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.private_profiles (user_id, email)
    VALUES (NEW.id, COALESCE(NEW.email, ''))
    ON CONFLICT (user_id) DO UPDATE
        SET email = EXCLUDED.email;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
    AFTER UPDATE OF email ON auth.users
    FOR EACH ROW
    WHEN (OLD.email IS DISTINCT FROM NEW.email)
    EXECUTE FUNCTION public.sync_private_profile_email();

INSERT INTO public.private_profiles (user_id, email)
SELECT auth_user.id, COALESCE(auth_user.email, '')
FROM auth.users AS auth_user
JOIN public.profiles AS public_profile ON public_profile.id = auth_user.id
ON CONFLICT (user_id) DO UPDATE
    SET email = EXCLUDED.email;

-- Posts table and policies
CREATE TABLE IF NOT EXISTS public.posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'house')),
    guild TEXT CHECK (guild IN ('octagram', 'chameleon', 'blue_jays')),
    code_snippet TEXT,
    code_language TEXT,
    image_url TEXT,
    tags TEXT[] DEFAULT ARRAY[]::TEXT[] NOT NULL,
    post_type TEXT NOT NULL DEFAULT 'post' CHECK (post_type IN ('post', 'dispatch')),
    event_date TEXT,
    event_location TEXT,
    upvotes_count INT NOT NULL DEFAULT 0,
    downvotes_count INT NOT NULL DEFAULT 0,
    comments_count INT NOT NULL DEFAULT 0,
    is_edited BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_dispatch
    ON public.posts (post_type, guild, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_posts_feed_created_at
    ON public.posts (visibility, guild, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_posts_feed_upvotes
    ON public.posts (visibility, guild, upvotes_count DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_posts_author_created_at
    ON public.posts (author_id, created_at DESC);

ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Posts audience visibility"
    ON public.posts FOR SELECT
    TO authenticated
    USING (
        visibility = 'public'
        OR guild = (SELECT guild FROM public.profiles WHERE id = auth.uid())
        OR (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin'
    );

CREATE POLICY "Admins and mods can view all posts"
    ON public.posts FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "Users can insert their own posts"
    ON public.posts FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = author_id);

CREATE POLICY "Users can update their own posts"
    ON public.posts FOR UPDATE
    TO authenticated
    USING (
        auth.uid() = author_id
        OR (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin'
    )
    WITH CHECK (
        auth.uid() = author_id
        OR (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin'
    );

CREATE POLICY "Users can delete their own posts"
    ON public.posts FOR DELETE
    TO authenticated
    USING (
        auth.uid() = author_id
        OR (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin'
    );

CREATE POLICY "Mods can delete any post"
    ON public.posts FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'mod'
        )
    );

CREATE POLICY "House mods can delete guild posts"
    ON public.posts FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.posts.guild
        )
    );

CREATE OR REPLACE FUNCTION public.enforce_not_restricted_before_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_restricted_until TIMESTAMPTZ;
BEGIN
    SELECT restricted_until
    INTO v_restricted_until
    FROM public.profiles
    WHERE id = NEW.author_id;

    IF v_restricted_until IS NOT NULL AND v_restricted_until > NOW() THEN
        RAISE EXCEPTION 'Your account is temporarily restricted until %', v_restricted_until
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_posts_reject_restricted_author ON public.posts;
CREATE TRIGGER trg_posts_reject_restricted_author
    BEFORE INSERT ON public.posts
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_not_restricted_before_insert();

CREATE OR REPLACE FUNCTION public.get_post_access_status(p_post_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_visibility TEXT;
    v_post_guild TEXT;
    v_author_id UUID;
    v_caller_role TEXT;
    v_caller_guild TEXT;
BEGIN
    SELECT visibility, guild, author_id
    INTO v_visibility, v_post_guild, v_author_id
    FROM public.posts
    WHERE id = p_post_id;

    IF NOT FOUND THEN
        RETURN 'not_found';
    END IF;

    -- If public post or has no guild restriction
    IF v_visibility = 'public' OR v_post_guild IS NULL THEN
        RETURN 'accessible';
    END IF;

    -- At this point, post is house-restricted
    IF auth.uid() IS NULL THEN
        RETURN 'unauthenticated';
    END IF;

    SELECT role, guild
    INTO v_caller_role, v_caller_guild
    FROM public.profiles
    WHERE id = auth.uid();

    IF auth.uid() = v_author_id OR v_caller_role IN ('admin', 'mod') OR v_caller_guild = v_post_guild THEN
        RETURN 'accessible';
    ELSE
        RETURN 'restricted';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_post_access_status(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_post_access_status(UUID) TO anon, authenticated;

-- Post votes table and policies
CREATE TABLE IF NOT EXISTS public.post_votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    vote INT NOT NULL CHECK (vote IN (-1, 1)),
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    UNIQUE (user_id, post_id)
);

ALTER TABLE public.post_votes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view votes"
    ON public.post_votes FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Users can cast or change own vote"
    ON public.post_votes FOR ALL
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.handle_post_vote_change()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE public.posts
        SET upvotes_count = COALESCE((SELECT COUNT(*) FROM public.post_votes WHERE post_id = OLD.post_id AND vote = 1), 0),
            downvotes_count = COALESCE((SELECT COUNT(*) FROM public.post_votes WHERE post_id = OLD.post_id AND vote = -1), 0)
        WHERE id = OLD.post_id;
        RETURN OLD;
    ELSE
        UPDATE public.posts
        SET upvotes_count = COALESCE((SELECT COUNT(*) FROM public.post_votes WHERE post_id = NEW.post_id AND vote = 1), 0),
            downvotes_count = COALESCE((SELECT COUNT(*) FROM public.post_votes WHERE post_id = NEW.post_id AND vote = -1), 0)
        WHERE id = NEW.post_id;
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_post_vote_change ON public.post_votes;
CREATE TRIGGER on_post_vote_change
    AFTER INSERT OR UPDATE OR DELETE ON public.post_votes
    FOR EACH ROW EXECUTE FUNCTION public.handle_post_vote_change();

CREATE OR REPLACE FUNCTION public.sync_author_karma_from_post_vote()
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
        FROM public.posts
        WHERE id = NEW.post_id;

        IF v_author_id IS NOT NULL AND NEW.user_id <> v_author_id THEN
            UPDATE public.profiles
            SET karma = COALESCE(karma, 0) + NEW.vote
            WHERE id = v_author_id;
        END IF;
        RETURN NEW;

    ELSIF TG_OP = 'DELETE' THEN
        SELECT author_id INTO v_author_id
        FROM public.posts
        WHERE id = OLD.post_id;

        IF v_author_id IS NOT NULL AND OLD.user_id <> v_author_id THEN
            UPDATE public.profiles
            SET karma = COALESCE(karma, 0) - OLD.vote
            WHERE id = v_author_id;
        END IF;
        RETURN OLD;

    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.post_id = OLD.post_id THEN
            SELECT author_id INTO v_author_id
            FROM public.posts
            WHERE id = NEW.post_id;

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
            FROM public.posts
            WHERE id = OLD.post_id;

            IF v_old_author_id IS NOT NULL AND OLD.user_id <> v_old_author_id THEN
                UPDATE public.profiles
                SET karma = COALESCE(karma, 0) - OLD.vote
                WHERE id = v_old_author_id;
            END IF;

            SELECT author_id INTO v_author_id
            FROM public.posts
            WHERE id = NEW.post_id;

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

DROP TRIGGER IF EXISTS trg_sync_author_karma ON public.post_votes;
CREATE TRIGGER trg_sync_author_karma
    AFTER INSERT OR UPDATE OR DELETE ON public.post_votes
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_author_karma_from_post_vote();

-- Post Bookmarks table and policies
CREATE TABLE IF NOT EXISTS public.post_bookmarks (
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_post_bookmarks_user_created
    ON public.post_bookmarks (user_id, created_at DESC);

ALTER TABLE public.post_bookmarks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own bookmarks"
    ON public.post_bookmarks FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own bookmarks"
    ON public.post_bookmarks FOR INSERT
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own bookmarks"
    ON public.post_bookmarks FOR DELETE
    USING (auth.uid() = user_id);

-- Post Polls tables and policies
CREATE TABLE IF NOT EXISTS public.post_polls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL UNIQUE REFERENCES public.posts(id) ON DELETE CASCADE,
    allow_custom_choices BOOLEAN NOT NULL DEFAULT false,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

ALTER TABLE public.post_polls ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Post polls are viewable for accessible posts"
    ON public.post_polls FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.posts
            WHERE posts.id = post_polls.post_id
        )
    );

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

CREATE POLICY "Poll options are viewable for accessible polls"
    ON public.post_poll_options FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.post_polls
            WHERE post_polls.id = post_poll_options.poll_id
        )
    );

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

CREATE POLICY "Users can view own poll votes"
    ON public.post_poll_votes FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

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

-- Comments table and policies
CREATE TABLE IF NOT EXISTS public.comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    image_url TEXT,
    parent_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
    reply_to_username TEXT,
    upvotes_count INT NOT NULL DEFAULT 0,
    downvotes_count INT NOT NULL DEFAULT 0,
    is_deleted BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Comments are viewable for accessible posts"
    ON public.comments FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.posts
            WHERE posts.id = comments.post_id
        )
    );

CREATE POLICY "Authenticated users can create comments"
    ON public.comments FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = author_id);

CREATE POLICY "Users can update own non-deleted comments"
    ON public.comments FOR UPDATE
    TO authenticated
    USING (auth.uid() = author_id AND is_deleted = false)
    WITH CHECK (auth.uid() = author_id);

CREATE POLICY "Admins and mods can update comments"
    ON public.comments FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "House mods can update guild comments"
    ON public.comments FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            JOIN public.posts po ON po.id = public.comments.post_id
            WHERE p.id = auth.uid()
              AND p.role = 'house_mod'
              AND p.guild IS NOT NULL
              AND po.guild = p.guild
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            JOIN public.posts po ON po.id = public.comments.post_id
            WHERE p.id = auth.uid()
              AND p.role = 'house_mod'
              AND p.guild IS NOT NULL
              AND po.guild = p.guild
        )
    );

CREATE POLICY "Users and admins can delete comments"
    ON public.comments FOR DELETE
    TO authenticated
    USING (
        auth.uid() = author_id
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "House mods can delete guild comments"
    ON public.comments FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            JOIN public.posts po ON po.id = public.comments.post_id
            WHERE p.id = auth.uid()
              AND p.role = 'house_mod'
              AND p.guild IS NOT NULL
              AND po.guild = p.guild
        )
    );

DROP TRIGGER IF EXISTS trg_comments_reject_restricted_author ON public.comments;
CREATE TRIGGER trg_comments_reject_restricted_author
    BEFORE INSERT ON public.comments
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_not_restricted_before_insert();

CREATE OR REPLACE FUNCTION public.handle_comment_count_change()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE public.posts
        SET comments_count = comments_count + 1
        WHERE id = NEW.post_id;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        IF OLD.is_deleted = false THEN
            UPDATE public.posts
            SET comments_count = GREATEST(0, comments_count - 1)
            WHERE id = OLD.post_id;
        END IF;
        RETURN OLD;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.is_deleted = false AND NEW.is_deleted = true THEN
            UPDATE public.posts
            SET comments_count = GREATEST(0, comments_count - 1)
            WHERE id = NEW.post_id;
        END IF;
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_comment_count_change ON public.comments;
CREATE TRIGGER on_comment_count_change
    AFTER INSERT OR UPDATE OR DELETE ON public.comments
    FOR EACH ROW EXECUTE FUNCTION public.handle_comment_count_change();

-- Comment votes table and policies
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

CREATE INDEX IF NOT EXISTS idx_comment_votes_comment_id_vote
    ON public.comment_votes(comment_id, vote);

ALTER TABLE public.comment_votes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own comment votes"
    ON public.comment_votes FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "Users can cast or change own comment vote"
    ON public.comment_votes FOR ALL
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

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
    FOR EACH ROW EXECUTE FUNCTION public.handle_comment_vote_change();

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

-- ID Verification table and policies
CREATE TABLE IF NOT EXISTS public.id_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    document_url TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    rejection_reason TEXT,
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    requested_account_type TEXT NOT NULL DEFAULT 'student' CHECK (requested_account_type IN ('student', 'instructor'))
);

ALTER TABLE public.id_verifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own verifications"
    ON public.id_verifications FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id OR (SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin');

CREATE POLICY "Users can insert own verifications"
    ON public.id_verifications FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins can update verifications"
    ON public.id_verifications FOR UPDATE
    TO authenticated
    USING ((SELECT role FROM public.profiles WHERE id = auth.uid()) = 'admin');

-- Singleton platform_settings table & RLS
CREATE TABLE IF NOT EXISTS public.platform_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    verification_intake_mode TEXT NOT NULL DEFAULT 'manual'
        CHECK (verification_intake_mode IN ('manual', 'auto_approve', 'auto_reject')),
    auto_reject_reason TEXT NOT NULL
        DEFAULT 'New verifications are currently paused. Please try again later.',
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

INSERT INTO public.platform_settings (id, verification_intake_mode)
VALUES (1, 'manual')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view platform settings"
    ON public.platform_settings FOR SELECT
    TO authenticated
    USING (true);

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

DROP POLICY IF EXISTS "Admins can insert platform settings" ON public.platform_settings;
CREATE POLICY "Admins can insert platform settings"
    ON public.platform_settings FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- Server-enforced BEFORE INSERT trigger on public.id_verifications
CREATE OR REPLACE FUNCTION public.apply_verification_intake_mode()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_mode TEXT;
    v_reject_reason TEXT;
    v_now TIMESTAMPTZ := TIMEZONE('utc'::text, NOW());
BEGIN
    v_caller_id := auth.uid();

    IF v_caller_id IS NOT NULL THEN
        SELECT role
        INTO v_caller_role
        FROM public.profiles
        WHERE id = v_caller_id;

        IF v_caller_role IS DISTINCT FROM 'admin' THEN
            NEW.status := 'pending';
            NEW.reviewed_by := NULL;
            NEW.reviewed_at := NULL;
            NEW.rejection_reason := NULL;
        END IF;
    END IF;

    IF NEW.status IS DISTINCT FROM 'pending' THEN
        RETURN NEW;
    END IF;

    SELECT verification_intake_mode, auto_reject_reason
    INTO v_mode, v_reject_reason
    FROM public.platform_settings
    WHERE id = 1;

    IF v_mode = 'auto_approve' AND NEW.requested_account_type IS DISTINCT FROM 'instructor' THEN
        NEW.status := 'approved';
        NEW.reviewed_at := v_now;
        NEW.rejection_reason := NULL;
        NEW.updated_at := v_now;
    ELSIF v_mode = 'auto_reject' THEN
        NEW.status := 'rejected';
        NEW.reviewed_at := v_now;
        NEW.rejection_reason := COALESCE(
            NULLIF(trim(v_reject_reason), ''),
            'New verifications are currently paused. Please try again later.'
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

-- Promote profiles.account_type to 'instructor' when an Instructor verification is approved
CREATE OR REPLACE FUNCTION public.sync_profile_on_verification_approved()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'approved'
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved')
       AND NEW.requested_account_type = 'instructor' THEN
        UPDATE public.profiles
        SET account_type = 'instructor',
            year_level = COALESCE(year_level, 5),
            updated_at = TIMEZONE('utc'::text, NOW())
        WHERE id = NEW.user_id;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_id_verifications_promote_account_type ON public.id_verifications;
CREATE TRIGGER trg_id_verifications_promote_account_type
    AFTER INSERT OR UPDATE OF status ON public.id_verifications
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_profile_on_verification_approved();

-- SECURITY INVOKER RPC returning latest verification row per user_id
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
            v.updated_at,
            v.requested_account_type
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
        latest.updated_at,
        latest.requested_account_type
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
        OR COALESCE(pp.first_name, '') ILIKE '%' || trim(p_search) || '%'
        OR COALESCE(pp.last_name, '') ILIKE '%' || trim(p_search) || '%'
        OR concat_ws(' ', pp.first_name, pp.last_name) ILIKE '%' || trim(p_search) || '%'
        OR latest.user_id::text ILIKE '%' || trim(p_search) || '%'
      )
    ORDER BY latest.created_at DESC, latest.id DESC
    LIMIT GREATEST(1, COALESCE(p_limit, 25))
    OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

REVOKE ALL ON FUNCTION public.get_latest_verifications(TEXT, TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_latest_verifications(TEXT, TEXT, INT, INT) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_admin_users(
    p_search TEXT DEFAULT '',
    p_role TEXT DEFAULT 'all',
    p_status TEXT DEFAULT 'all',
    p_verification TEXT DEFAULT 'all',
    p_guild TEXT DEFAULT 'all',
    p_account_type TEXT DEFAULT 'all',
    p_sort TEXT DEFAULT 'newest',
    p_limit INT DEFAULT 50,
    p_offset INT DEFAULT 0
)
RETURNS TABLE (
    id UUID,
    username TEXT,
    display_name TEXT,
    avatar_url TEXT,
    role TEXT,
    account_type TEXT,
    guild TEXT,
    karma INTEGER,
    restricted_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    email TEXT,
    first_name TEXT,
    last_name TEXT,
    verification_id UUID,
    verification_status TEXT,
    verification_requested_account_type TEXT,
    verification_rejection_reason TEXT,
    verification_document_url TEXT,
    verification_reviewed_by UUID,
    verification_reviewed_at TIMESTAMPTZ,
    verification_created_at TIMESTAMPTZ,
    verification_updated_at TIMESTAMPTZ,
    total_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_search TEXT := COALESCE(trim(p_search), '');
    v_role TEXT := COALESCE(NULLIF(trim(p_role), ''), 'all');
    v_status TEXT := COALESCE(NULLIF(trim(p_status), ''), 'all');
    v_verification TEXT := COALESCE(NULLIF(trim(p_verification), ''), 'all');
    v_guild TEXT := COALESCE(NULLIF(trim(p_guild), ''), 'all');
    v_account_type TEXT := COALESCE(NULLIF(trim(p_account_type), ''), 'all');
    v_sort TEXT := COALESCE(NULLIF(trim(p_sort), ''), 'newest');
    v_limit INT := GREATEST(1, LEAST(200, COALESCE(p_limit, 50)));
    v_offset INT := GREATEST(0, COALESCE(p_offset, 0));
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    SELECT pr.role
    INTO v_caller_role
    FROM public.profiles pr
    WHERE pr.id = v_caller_id;

    IF v_caller_role NOT IN ('admin', 'mod') THEN
        RAISE EXCEPTION 'Forbidden: Staff privileges required'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        p.username,
        p.display_name,
        p.avatar_url,
        p.role,
        p.account_type,
        p.guild,
        p.karma,
        p.restricted_until,
        p.created_at,
        p.updated_at,
        COALESCE(pp.email, '')::TEXT AS email,
        pp.first_name,
        pp.last_name,
        lv.id AS verification_id,
        lv.status AS verification_status,
        lv.requested_account_type AS verification_requested_account_type,
        lv.rejection_reason AS verification_rejection_reason,
        lv.document_url AS verification_document_url,
        lv.reviewed_by AS verification_reviewed_by,
        lv.reviewed_at AS verification_reviewed_at,
        lv.created_at AS verification_created_at,
        lv.updated_at AS verification_updated_at,
        COUNT(*) OVER() AS total_count
    FROM public.profiles p
    LEFT JOIN public.private_profiles pp ON pp.user_id = p.id
    LEFT JOIN LATERAL (
        SELECT
            v.id,
            v.status,
            v.requested_account_type,
            v.rejection_reason,
            v.document_url,
            v.reviewed_by,
            v.reviewed_at,
            v.created_at,
            v.updated_at
        FROM public.id_verifications v
        WHERE v.user_id = p.id
        ORDER BY v.created_at DESC, v.id DESC
        LIMIT 1
    ) lv ON TRUE
    WHERE (v_role = 'all' OR p.role = v_role)
      AND (
          v_status = 'all'
          OR (v_status = 'restricted' AND p.restricted_until IS NOT NULL AND p.restricted_until > NOW())
          OR (v_status = 'active' AND (p.restricted_until IS NULL OR p.restricted_until <= NOW()))
      )
      AND (
          v_verification = 'all'
          OR (v_verification = 'none' AND lv.id IS NULL)
          OR (v_verification <> 'none' AND lv.status = v_verification)
      )
      AND (
          v_guild = 'all'
          OR (v_guild = 'none' AND p.guild IS NULL)
          OR (v_guild <> 'none' AND p.guild = v_guild)
      )
      AND (v_account_type = 'all' OR p.account_type = v_account_type)
      AND (
          v_search = ''
          OR COALESCE(p.username, '') ILIKE '%' || v_search || '%'
          OR COALESCE(p.display_name, '') ILIKE '%' || v_search || '%'
          OR COALESCE(pp.email, '') ILIKE '%' || v_search || '%'
          OR COALESCE(pp.first_name, '') ILIKE '%' || v_search || '%'
          OR COALESCE(pp.last_name, '') ILIKE '%' || v_search || '%'
          OR concat_ws(' ', pp.first_name, pp.last_name) ILIKE '%' || v_search || '%'
          OR p.id::text ILIKE '%' || v_search || '%'
      )
    ORDER BY
        CASE WHEN v_sort = 'oldest' THEN p.created_at END ASC NULLS LAST,
        CASE WHEN v_sort = 'karma' THEN p.karma END DESC NULLS LAST,
        CASE WHEN v_sort = 'name' THEN lower(p.username) END ASC NULLS LAST,
        CASE WHEN v_sort NOT IN ('oldest', 'name') THEN p.created_at END DESC NULLS LAST,
        CASE WHEN v_sort IN ('oldest', 'name') THEN p.id END ASC,
        p.id DESC
    LIMIT v_limit
    OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_users(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_users(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INT, INT) TO authenticated;

-- Reports & Moderation queue
CREATE TABLE IF NOT EXISTS public.reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment')),
    target_id UUID NOT NULL,
    guild TEXT CHECK (guild IN ('octagram', 'chameleon', 'blue_jays')),
    reason TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'misinformation', 'inappropriate', 'other')),
    details TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
    moderator_note TEXT,
    resolution_action TEXT CHECK (resolution_action IN ('dismiss', 'warn', 'restrict_1h', 'restrict_6h', 'restrict_24h', 'restrict_3d', 'restrict_7d', 'remove_content')),
    assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS reports_unique_open_reporter_target 
    ON public.reports (reporter_id, target_type, target_id) 
    WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_reports_status_created 
    ON public.reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_guild_status 
    ON public.reports (guild, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_target 
    ON public.reports (target_type, target_id);

CREATE INDEX IF NOT EXISTS idx_reports_assigned_status
    ON public.reports (assigned_to, status);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can insert own reports"
    ON public.reports FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = reporter_id
        AND status = 'open'
        AND moderator_note IS NULL
        AND resolution_action IS NULL
        AND assigned_to IS NULL
        AND assigned_at IS NULL
        AND resolved_by IS NULL
        AND resolved_at IS NULL
    );

CREATE POLICY "Users can view own reports"
    ON public.reports FOR SELECT
    TO authenticated
    USING (auth.uid() = reporter_id);

CREATE POLICY "Admins and mods can view all reports"
    ON public.reports FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "House mods can view guild reports"
    ON public.reports FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.reports.guild
        )
    );

CREATE POLICY "Admins and mods can update all reports"
    ON public.reports FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "House mods can update guild reports"
    ON public.reports FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.reports.guild
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.reports.guild
        )
    );

-- Moderation actions audit table & staff-only RLS
CREATE TABLE IF NOT EXISTS public.moderation_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    target_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment', 'user', 'verification', 'appeal', 'case', 'settings')),
    target_id UUID NOT NULL,
    guild TEXT CHECK (guild IN ('octagram', 'chameleon', 'blue_jays')),
    action TEXT NOT NULL CHECK (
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
    ),
    moderator_note TEXT,
    public_explanation TEXT,
    report_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

CREATE INDEX IF NOT EXISTS idx_moderation_actions_target_user
    ON public.moderation_actions (target_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_actions_guild_created
    ON public.moderation_actions (guild, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_actions_actor
    ON public.moderation_actions (actor_id, created_at DESC);

ALTER TABLE public.moderation_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins and mods can view all moderation actions"
    ON public.moderation_actions FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "House mods can view guild moderation actions"
    ON public.moderation_actions FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.moderation_actions.guild
        )
    );

CREATE POLICY "Admins and mods can insert moderation actions"
    ON public.moderation_actions FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = actor_id
        AND EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "House mods can insert guild moderation actions"
    ON public.moderation_actions FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = actor_id
        AND EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.moderation_actions.guild
        )
    );

-- Moderation appeals table & RLS
CREATE TABLE IF NOT EXISTS public.moderation_appeals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    action_id UUID NOT NULL REFERENCES public.moderation_actions(id) ON DELETE CASCADE,
    appellant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    review_note TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

CREATE UNIQUE INDEX IF NOT EXISTS moderation_appeals_unique_action_appellant
    ON public.moderation_appeals (action_id, appellant_id);

CREATE INDEX IF NOT EXISTS idx_moderation_appeals_status_created
    ON public.moderation_appeals (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_appeals_appellant_created
    ON public.moderation_appeals (appellant_id, created_at DESC);

ALTER TABLE public.moderation_appeals ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_moderation_action_target(
    p_action_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.moderation_actions
        WHERE id = p_action_id
          AND target_user_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_moderation_action_target(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_moderation_action_target(UUID) TO authenticated;

CREATE POLICY "Users can insert own moderation appeals"
    ON public.moderation_appeals FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = appellant_id
        AND status = 'pending'
        AND reviewed_by IS NULL
        AND review_note IS NULL
        AND reviewed_at IS NULL
        AND public.is_moderation_action_target(action_id)
    );

CREATE POLICY "Users can view own moderation appeals"
    ON public.moderation_appeals FOR SELECT
    TO authenticated
    USING (auth.uid() = appellant_id);

CREATE POLICY "Admins and mods can view all moderation appeals"
    ON public.moderation_appeals FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "House mods can view guild moderation appeals"
    ON public.moderation_appeals FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            JOIN public.moderation_actions ma ON ma.id = public.moderation_appeals.action_id
            WHERE p.id = auth.uid()
              AND p.role = 'house_mod'
              AND p.guild IS NOT NULL
              AND ma.guild = p.guild
        )
    );

CREATE POLICY "Admins and mods can update all moderation appeals"
    ON public.moderation_appeals FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "House mods can update guild moderation appeals"
    ON public.moderation_appeals FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            JOIN public.moderation_actions ma ON ma.id = public.moderation_appeals.action_id
            WHERE p.id = auth.uid()
              AND p.role = 'house_mod'
              AND p.guild IS NOT NULL
              AND ma.guild = p.guild
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            JOIN public.moderation_actions ma ON ma.id = public.moderation_appeals.action_id
            WHERE p.id = auth.uid()
              AND p.role = 'house_mod'
              AND p.guild IS NOT NULL
              AND ma.guild = p.guild
        )
    );

-- Unified moderation cases & internal notes
CREATE TABLE IF NOT EXISTS public.moderation_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment', 'user', 'appeal')),
    target_id UUID NOT NULL,
    guild TEXT CHECK (guild IN ('octagram', 'chameleon', 'blue_jays')),
    title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 180),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    report_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    action_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    appeal_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_status_priority
    ON public.moderation_cases (status, priority, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_assigned
    ON public.moderation_cases (assigned_to, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_subject
    ON public.moderation_cases (subject_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_guild_status
    ON public.moderation_cases (guild, status, created_at DESC);

ALTER TABLE public.moderation_cases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins and mods can manage all moderation cases"
    ON public.moderation_cases FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'mod')
        )
    );

CREATE POLICY "House mods can manage guild moderation cases"
    ON public.moderation_cases FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.moderation_cases.guild
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
              AND role = 'house_mod'
              AND guild IS NOT NULL
              AND guild = public.moderation_cases.guild
        )
    );

CREATE TABLE IF NOT EXISTS public.moderation_case_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES public.moderation_cases(id) ON DELETE CASCADE,
    author_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW())
);

CREATE INDEX IF NOT EXISTS idx_moderation_case_notes_case_created
    ON public.moderation_case_notes (case_id, created_at ASC);

ALTER TABLE public.moderation_case_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can view accessible case notes"
    ON public.moderation_case_notes FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.moderation_cases mc
            WHERE mc.id = moderation_case_notes.case_id
        )
    );

CREATE POLICY "Staff can insert notes on accessible cases"
    ON public.moderation_case_notes FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = author_id
        AND EXISTS (
            SELECT 1 FROM public.moderation_cases mc
            WHERE mc.id = moderation_case_notes.case_id
        )
    );

CREATE OR REPLACE FUNCTION public.admin_request_reverification(
    p_target_user_id UUID,
    p_reason TEXT DEFAULT NULL
)
RETURNS public.id_verifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id UUID := auth.uid();
    v_actor_role TEXT;
    v_target_role TEXT;
    v_target_guild TEXT;
    v_target_account_type TEXT;
    v_latest_doc_url TEXT;
    v_now TIMESTAMPTZ := TIMEZONE('utc'::text, NOW());
    v_reason TEXT;
    v_inserted public.id_verifications;
BEGIN
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT role INTO v_actor_role
    FROM public.profiles
    WHERE id = v_actor_id;

    IF v_actor_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Only administrators can require user reverification.';
    END IF;

    SELECT role, guild, COALESCE(account_type, 'student')
    INTO v_target_role, v_target_guild, v_target_account_type
    FROM public.profiles
    WHERE id = p_target_user_id;

    IF v_target_role IS NULL THEN
        RAISE EXCEPTION 'Target user profile not found.';
    END IF;

    IF v_target_role = 'admin' THEN
        RAISE EXCEPTION 'Cannot force reverification on an administrator account.';
    END IF;

    SELECT document_url, COALESCE(requested_account_type, v_target_account_type)
    INTO v_latest_doc_url, v_target_account_type
    FROM public.id_verifications
    WHERE user_id = p_target_user_id
    ORDER BY created_at DESC, id DESC
    LIMIT 1;

    v_reason := COALESCE(
        NULLIF(trim(p_reason), ''),
        'An administrator has requested that you re-verify your GCT ID. Please upload a fresh, clear photo of your ID.'
    );

    INSERT INTO public.id_verifications (
        user_id,
        document_url,
        status,
        rejection_reason,
        reviewed_by,
        reviewed_at,
        requested_account_type,
        created_at,
        updated_at
    )
    VALUES (
        p_target_user_id,
        COALESCE(NULLIF(trim(v_latest_doc_url), ''), 'reverification-required'),
        'rejected',
        v_reason,
        v_actor_id,
        v_now,
        v_target_account_type,
        v_now,
        v_now
    )
    RETURNING * INTO v_inserted;

    INSERT INTO public.moderation_actions (
        actor_id,
        target_user_id,
        target_type,
        target_id,
        guild,
        action,
        moderator_note,
        public_explanation,
        report_ids,
        metadata,
        created_at
    )
    VALUES (
        v_actor_id,
        p_target_user_id,
        'verification',
        v_inserted.id,
        v_target_guild,
        'verify_reverify',
        v_reason,
        v_reason,
        ARRAY[]::UUID[],
        jsonb_build_object('requested_account_type', v_target_account_type),
        v_now
    );

    INSERT INTO public.notifications (
        recipient_id,
        actor_id,
        type,
        title,
        body,
        profile_id,
        data,
        created_at
    )
    VALUES (
        p_target_user_id,
        v_actor_id,
        'moderation',
        'ID Reverification Required',
        v_reason,
        p_target_user_id,
        jsonb_build_object(
            'type', 'moderation',
            'verificationId', v_inserted.id,
            'action', 'verify_reverify'
        ),
        v_now
    );

    RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_request_reverification(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_request_reverification(UUID, TEXT) TO authenticated;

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
      AND action IN ('warn', 'restrict_1h', 'restrict_6h', 'restrict_24h', 'restrict_3d', 'restrict_7d', 'remove_content', 'lift_restriction');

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

-- -----------------------------------------------------------------------------
-- MESSAGING & PRESENCE (Direct & Group Messages)
-- -----------------------------------------------------------------------------

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS show_active_status BOOLEAN NOT NULL DEFAULT TRUE,
ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ DEFAULT NOW(),
ADD COLUMN IF NOT EXISTS expo_push_token TEXT,
ADD COLUMN IF NOT EXISTS karma INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type TEXT NOT NULL DEFAULT 'direct' CHECK (type IN ('direct', 'group')),
    title TEXT,
    avatar_url TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.conversation_participants (
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    is_muted BOOLEAN NOT NULL DEFAULT FALSE,
    nickname TEXT,
    last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT,
    media_urls TEXT[] DEFAULT '{}',
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    shared_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
    message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'system')),
    edited_at TIMESTAMPTZ,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    pinned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    unsent_at TIMESTAMPTZ,
    reply_to_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
    reactions JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT message_has_payload CHECK (
        (unsent_at IS NOT NULL) OR
        (content IS NOT NULL AND length(trim(content)) > 0) OR
        (media_urls IS NOT NULL AND array_length(media_urls, 1) > 0) OR
        (attachments IS NOT NULL AND jsonb_typeof(attachments) = 'array' AND jsonb_array_length(attachments) > 0) OR
        (shared_post_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_conversations_updated ON public.conversations (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_participants_user ON public.conversation_participants (user_id, last_read_at);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON public.messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created_at_desc ON public.messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_shared_post ON public.messages (shared_post_id) WHERE shared_post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_messages_reply_to_id ON public.messages (reply_to_id) WHERE reply_to_id IS NOT NULL;

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view conversations they participate in"
    ON public.conversations FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.conversation_participants
            WHERE conversation_participants.conversation_id = conversations.id
              AND conversation_participants.user_id = auth.uid()
        )
    );

CREATE POLICY "Users can update conversations they participate in"
    ON public.conversations FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.conversation_participants
            WHERE conversation_participants.conversation_id = conversations.id
              AND conversation_participants.user_id = auth.uid()
        )
    );

CREATE POLICY "Authenticated users can create conversations"
    ON public.conversations FOR INSERT
    WITH CHECK (auth.uid() IS NOT NULL);

CREATE OR REPLACE FUNCTION public.is_conversation_member(
    p_conversation_id UUID,
    p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.conversation_participants
        WHERE conversation_id = p_conversation_id
          AND user_id = p_user_id
    );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_admin(
    p_conversation_id UUID,
    p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.conversation_participants
        WHERE conversation_id = p_conversation_id
          AND user_id = p_user_id
          AND role = 'admin'
    );
$$;

CREATE POLICY "Users can view participants in their conversations"
    ON public.conversation_participants FOR SELECT
    USING (public.is_conversation_member(conversation_id));

CREATE POLICY "Members can update participant records in their conversations"
    ON public.conversation_participants FOR UPDATE
    USING (public.is_conversation_member(conversation_id))
    WITH CHECK (public.is_conversation_member(conversation_id));

CREATE POLICY "Users can insert participants into conversations they belong to or create"
    ON public.conversation_participants FOR INSERT
    WITH CHECK (
        auth.uid() IS NOT NULL AND (
            auth.uid() = user_id OR
            public.is_conversation_member(conversation_id) OR
            EXISTS (
                SELECT 1 FROM public.conversations AS c
                WHERE c.id = conversation_participants.conversation_id
                  AND c.created_by = auth.uid()
            )
        )
    );

CREATE POLICY "Members can leave or remove members in their conversations"
    ON public.conversation_participants FOR DELETE
    USING (
        auth.uid() = user_id OR
        public.is_conversation_member(conversation_id)
    );

CREATE POLICY "Users can view messages in their conversations"
    ON public.messages FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.conversation_participants
            WHERE conversation_participants.conversation_id = messages.conversation_id
              AND conversation_participants.user_id = auth.uid()
        )
    );

CREATE POLICY "Users can insert messages into their conversations"
    ON public.messages FOR INSERT
    WITH CHECK (
        auth.uid() = sender_id AND
        EXISTS (
            SELECT 1 FROM public.conversation_participants
            WHERE conversation_participants.conversation_id = messages.conversation_id
              AND conversation_participants.user_id = auth.uid()
        ) AND
        NOT EXISTS (
            SELECT 1
            FROM public.conversations c
            JOIN public.conversation_participants cp ON cp.conversation_id = c.id
            WHERE c.id = messages.conversation_id
              AND c.type = 'direct'
              AND cp.user_id <> auth.uid()
              AND public.is_user_blocked_between(auth.uid(), cp.user_id)
        )
    );

CREATE POLICY "Members can update messages in their conversations"
    ON public.messages FOR UPDATE
    USING (public.is_conversation_member(conversation_id))
    WITH CHECK (public.is_conversation_member(conversation_id));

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

CREATE OR REPLACE FUNCTION public.create_group_conversation(
    p_title TEXT,
    p_participant_ids UUID[]
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    current_uid UUID;
    new_conv_id UUID;
    clean_title TEXT;
    pid UUID;
BEGIN
    current_uid := auth.uid();
    IF current_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    clean_title := trim(COALESCE(p_title, ''));
    IF length(clean_title) = 0 THEN
        clean_title := 'Group Chat';
    END IF;

    IF p_participant_ids IS NULL OR array_length(p_participant_ids, 1) < 2 THEN
        RAISE EXCEPTION 'Group chat requires at least 2 other members';
    END IF;

    INSERT INTO public.conversations (type, title, created_by, updated_at)
    VALUES ('group', clean_title, current_uid, NOW())
    RETURNING id INTO new_conv_id;

    INSERT INTO public.conversation_participants (conversation_id, user_id, role, last_read_at)
    VALUES (new_conv_id, current_uid, 'admin', NOW());

    FOREACH pid IN ARRAY p_participant_ids LOOP
        IF pid <> current_uid THEN
            INSERT INTO public.conversation_participants (conversation_id, user_id, role, last_read_at)
            VALUES (new_conv_id, pid, 'member', NOW())
            ON CONFLICT (conversation_id, user_id) DO NOTHING;
        END IF;
    END LOOP;

    RETURN new_conv_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_message_inserted()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
    UPDATE public.conversations
    SET updated_at = NEW.created_at
    WHERE id = NEW.conversation_id;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_message_inserted ON public.messages;
CREATE TRIGGER trg_message_inserted
    AFTER INSERT ON public.messages
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_message_inserted();

CREATE OR REPLACE FUNCTION public.delete_empty_group_conversation(target_conversation_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_current_uid UUID;
    v_created_by UUID;
    v_type TEXT;
    v_participant_count INT;
    v_other_participant_count INT;
BEGIN
    v_current_uid := auth.uid();
    IF v_current_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT created_by, type
    INTO v_created_by, v_type
    FROM public.conversations
    WHERE id = target_conversation_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Conversation not found';
    END IF;

    IF v_type <> 'group' THEN
        RAISE EXCEPTION 'Only group conversations can be deleted';
    END IF;

    IF v_created_by IS DISTINCT FROM v_current_uid THEN
        RAISE EXCEPTION 'Only the group creator can delete this conversation';
    END IF;

    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE user_id <> v_current_uid)
    INTO
        v_participant_count,
        v_other_participant_count
    FROM public.conversation_participants
    WHERE conversation_id = target_conversation_id;

    IF v_participant_count > 1 OR v_other_participant_count > 0 THEN
        RAISE EXCEPTION 'Cannot delete group with other participants present';
    END IF;

    DELETE FROM public.conversations
    WHERE id = target_conversation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_empty_group_conversation(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_empty_group_conversation(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.add_group_participants(
    p_conversation_id UUID,
    p_user_ids UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    current_uid UUID;
    is_member BOOLEAN;
    pid UUID;
BEGIN
    current_uid := auth.uid();
    IF current_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.conversation_participants
        WHERE conversation_id = p_conversation_id AND user_id = current_uid
    ) INTO is_member;

    IF NOT is_member THEN
        RAISE EXCEPTION 'Only members can add participants to a group';
    END IF;

    FOREACH pid IN ARRAY p_user_ids LOOP
        INSERT INTO public.conversation_participants (conversation_id, user_id, role, last_read_at)
        VALUES (p_conversation_id, pid, 'member', NOW())
        ON CONFLICT (conversation_id, user_id) DO NOTHING;
    END LOOP;

    UPDATE public.conversations
    SET updated_at = NOW()
    WHERE id = p_conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_group_conversation(p_conversation_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    current_uid UUID;
BEGIN
    current_uid := auth.uid();
    IF current_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    DELETE FROM public.conversation_participants
    WHERE conversation_id = p_conversation_id AND user_id = current_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_or_leave_conversation(p_conversation_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    current_uid UUID;
    remaining_count INT;
BEGIN
    current_uid := auth.uid();
    IF current_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    DELETE FROM public.conversation_participants
    WHERE conversation_id = p_conversation_id
      AND user_id = current_uid;

    SELECT COUNT(*) INTO remaining_count
    FROM public.conversation_participants
    WHERE conversation_id = p_conversation_id;

    IF remaining_count = 0 THEN
        DELETE FROM public.conversations
        WHERE id = p_conversation_id;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_or_leave_conversation(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_or_leave_conversation(UUID) TO authenticated;

ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER TABLE public.conversation_participants REPLICA IDENTITY FULL;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_participants;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- -----------------------------------------------------------------------------
-- NOTIFICATIONS SYSTEM (In-App Notifications, Preferences, & Push Tokens)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK (type IN ('comment', 'reply', 'mention', 'message', 'moderation', 'dispatch', 'follow')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
    comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE,
    profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
    ON public.notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
    ON public.notifications (recipient_id)
    WHERE read_at IS NULL;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (auth.uid() = recipient_id);

CREATE POLICY "Users can update own notifications"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (auth.uid() = recipient_id)
    WITH CHECK (auth.uid() = recipient_id);

CREATE POLICY "Users can delete own notifications"
    ON public.notifications FOR DELETE
    TO authenticated
    USING (auth.uid() = recipient_id);

ALTER TABLE public.notifications REPLICA IDENTITY FULL;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.notification_preferences (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    comments_enabled BOOLEAN NOT NULL DEFAULT true,
    replies_enabled BOOLEAN NOT NULL DEFAULT true,
    mentions_enabled BOOLEAN NOT NULL DEFAULT true,
    messages_enabled BOOLEAN NOT NULL DEFAULT true,
    dispatches_enabled BOOLEAN NOT NULL DEFAULT true,
    follows_enabled BOOLEAN NOT NULL DEFAULT true,
    push_enabled BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own notification preferences"
    ON public.notification_preferences FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own notification preferences"
    ON public.notification_preferences FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own notification preferences"
    ON public.notification_preferences FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.user_push_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    expo_push_token TEXT NOT NULL,
    platform TEXT NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
    device_name TEXT,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, expo_push_token)
);

ALTER TABLE public.user_push_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own push tokens"
    ON public.user_push_tokens FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own push tokens"
    ON public.user_push_tokens FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own push tokens"
    ON public.user_push_tokens FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own push tokens"
    ON public.user_push_tokens FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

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

DROP TRIGGER IF EXISTS notify_on_comment_insert ON public.comments;
CREATE TRIGGER notify_on_comment_insert
    AFTER INSERT ON public.comments
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_comment_notifications();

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

DROP TRIGGER IF EXISTS notify_on_post_mention_insert ON public.posts;
CREATE TRIGGER notify_on_post_mention_insert
    AFTER INSERT ON public.posts
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_post_mention_notifications();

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

DROP TRIGGER IF EXISTS notify_on_message_insert ON public.messages;
CREATE TRIGGER notify_on_message_insert
    AFTER INSERT ON public.messages
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_message_notifications();

CREATE OR REPLACE FUNCTION public.handle_conversation_read_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.last_read_at IS DISTINCT FROM OLD.last_read_at THEN
        UPDATE public.notifications
        SET read_at = NOW()
        WHERE recipient_id = NEW.user_id
          AND conversation_id = NEW.conversation_id
          AND type = 'message'
          AND read_at IS NULL;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mark_message_notifications_read_on_last_read ON public.conversation_participants;
CREATE TRIGGER mark_message_notifications_read_on_last_read
    AFTER UPDATE OF last_read_at ON public.conversation_participants
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_conversation_read_notifications();

CREATE OR REPLACE FUNCTION public.notify_moderation_outcome(
    p_recipient_id UUID,
    p_title TEXT,
    p_body TEXT,
    p_post_id UUID DEFAULT NULL,
    p_comment_id UUID DEFAULT NULL,
    p_data JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_clean_data JSONB;
    v_notification_id UUID;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated'
            USING ERRCODE = '42501';
    END IF;

    SELECT role
    INTO v_caller_role
    FROM public.profiles
    WHERE id = v_caller_id;

    IF v_caller_role IS NULL OR v_caller_role NOT IN ('admin', 'mod', 'house_mod') THEN
        RAISE EXCEPTION 'Only moderation staff can send moderation notifications'
            USING ERRCODE = '42501';
    END IF;

    IF p_recipient_id IS NULL THEN
        RAISE EXCEPTION 'Recipient ID is required';
    END IF;

    v_clean_data := CASE
        WHEN jsonb_typeof(COALESCE(p_data, '{}'::jsonb)) = 'object'
            THEN COALESCE(p_data, '{}'::jsonb) - 'moderator_note'
        ELSE '{}'::jsonb
    END;

    INSERT INTO public.notifications (
        recipient_id,
        actor_id,
        type,
        title,
        body,
        post_id,
        comment_id,
        data
    )
    VALUES (
        p_recipient_id,
        NULL,
        'moderation',
        p_title,
        p_body,
        p_post_id,
        p_comment_id,
        v_clean_data
    )
    RETURNING id INTO v_notification_id;

    RETURN v_notification_id;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_moderation_outcome(UUID, TEXT, TEXT, UUID, UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.notify_moderation_outcome(UUID, TEXT, TEXT, UUID, UUID, JSONB) TO authenticated;

-- Push notification dispatch trigger (pg_net -> send-push Edge Function)
CREATE EXTENSION IF NOT EXISTS pg_net;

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

DROP TRIGGER IF EXISTS dispatch_push_on_notification_insert ON public.notifications;
CREATE TRIGGER dispatch_push_on_notification_insert
    AFTER INSERT ON public.notifications
    FOR EACH ROW
    EXECUTE FUNCTION public.dispatch_push_notification();

-- -----------------------------------------------------------------------------
-- User Blocking & Following
-- -----------------------------------------------------------------------------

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

CREATE POLICY "Users can view own block relationships"
    ON public.user_blocks FOR SELECT
    TO authenticated
    USING (auth.uid() = blocker_id OR auth.uid() = blocked_id);

CREATE POLICY "Users can block other users"
    ON public.user_blocks FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = blocker_id AND blocker_id <> blocked_id);

CREATE POLICY "Users can unblock users they blocked"
    ON public.user_blocks FOR DELETE
    TO authenticated
    USING (auth.uid() = blocker_id);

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

CREATE POLICY "Follow relationships are viewable by authenticated users"
    ON public.user_follows FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Users can follow non-blocked users"
    ON public.user_follows FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = follower_id
        AND follower_id <> following_id
        AND NOT public.is_user_blocked_between(follower_id, following_id)
    );

CREATE POLICY "Users can unfollow or remove followers"
    ON public.user_follows FOR DELETE
    TO authenticated
    USING (auth.uid() = follower_id OR auth.uid() = following_id);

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
