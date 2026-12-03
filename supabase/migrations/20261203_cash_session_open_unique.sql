-- Prevent two concurrent open sessions on the same register.
-- Without this, a check-then-insert race allows duplicate open sessions.
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_session_one_open_per_register
  ON public.cash_session (register_id)
  WHERE status = 'open';
