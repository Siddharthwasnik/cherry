-- Adds a top-level `email_verified` claim to Supabase access tokens, derived
-- from the service-controlled auth.users.email_confirmed_at column.
--
-- This migration is guarded so it is a no-op on plain PostgreSQL (CI, local
-- development) where the Supabase `auth` schema and `supabase_auth_admin` role
-- do not exist.
--
-- After applying, enable the hook in the Supabase dashboard:
-- Authentication -> Hooks -> Custom Access Token -> public.custom_access_token_hook
-- Until it is enabled, tokens have no `email_verified` claim and the API fails
-- closed for routes that require a confirmed email.

DO $$
BEGIN
  IF to_regclass('auth.users') IS NOT NULL
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN

    EXECUTE $hook$
      CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)
      RETURNS jsonb
      LANGUAGE plpgsql
      STABLE
      SET search_path = ''
      AS $fn$
      DECLARE
        claims jsonb;
        email_verified boolean;
      BEGIN
        SELECT (u.email_confirmed_at IS NOT NULL)
          INTO email_verified
          FROM auth.users AS u
         WHERE u.id = (event->>'user_id')::uuid;

        claims := COALESCE(event->'claims', '{}'::jsonb);
        claims := jsonb_set(
          claims,
          '{email_verified}',
          to_jsonb(COALESCE(email_verified, false)),
          true
        );

        RETURN jsonb_set(event, '{claims}', claims, true);
      END;
      $fn$;
    $hook$;

    EXECUTE 'GRANT USAGE ON SCHEMA public TO supabase_auth_admin';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin';
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) FROM PUBLIC, anon, authenticated';
  END IF;
END
$$;
