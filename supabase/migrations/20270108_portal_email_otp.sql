-- Portal signup: prove control of the mailbox before creating/linking an account.
-- Codes are stored hashed, expire, and are single-use. Only the service role touches this table.

CREATE TABLE IF NOT EXISTS public.portal_email_otp (
  email      text PRIMARY KEY,
  code_hash  text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts   int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.portal_email_otp ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portal_email_otp FROM anon, authenticated;

-- Replaces admin.listUsers({ perPage: 200 }), which silently misses users past the first page.
CREATE OR REPLACE FUNCTION public.portal_auth_user_exists(p_email text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = lower(p_email));
$$;

REVOKE ALL ON FUNCTION public.portal_auth_user_exists(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_auth_user_exists(text) TO service_role;
