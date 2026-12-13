-- Migration: 20261129_push_notification_trigger.sql
-- Dispatches system push notifications via pg_net -> send-push Edge Function
-- whenever a row is inserted into public.notifications.
--
-- Required Supabase Vault secrets (run once in Supabase SQL Editor):
--   SELECT vault.create_secret('https://<project-ref>.supabase.co', 'supabase_url');
--   SELECT vault.create_secret('<your-webhook-secret>', 'push_webhook_secret');
-- Also set the same webhook secret as the send-push Edge Function's
-- PUSH_WEBHOOK_SECRET environment variable.
--
-- Fails open (skips quietly with a warning) if Vault secrets are not configured
-- so inserts into public.notifications never fail.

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
