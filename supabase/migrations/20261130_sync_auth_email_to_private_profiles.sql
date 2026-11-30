-- Keep the private profile email aligned with Supabase Auth after email confirmation.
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
