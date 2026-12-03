-- Single-session enforcement: one active device per user
ALTER TABLE public.user_profile
  ADD COLUMN IF NOT EXISTS active_session_token uuid;

-- Index for fast token lookups in middleware
CREATE INDEX IF NOT EXISTS idx_user_profile_session_token
  ON public.user_profile (active_session_token)
  WHERE active_session_token IS NOT NULL;
