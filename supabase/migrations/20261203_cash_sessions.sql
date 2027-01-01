-- =============================================
-- ARK Workshop — Módulo Caja: sesiones y movimientos
-- =============================================

-- Soft-delete en cash_register (ya existe la tabla)
ALTER TABLE public.cash_register
  ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false;

-- Sesión de caja: apertura → cierre
CREATE TABLE public.cash_session (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  register_id uuid NOT NULL REFERENCES public.cash_register(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  -- Apertura
  opened_by uuid REFERENCES public.user_profile(id) ON DELETE SET NULL,
  opened_at timestamptz NOT NULL DEFAULT now(),
  opening_amount integer NOT NULL DEFAULT 0 CHECK (opening_amount >= 0),
  opening_notes text,
  -- Cierre
  closed_by uuid REFERENCES public.user_profile(id) ON DELETE SET NULL,
  closed_at timestamptz,
  closing_expected integer,   -- calculado al cerrar: opening + ingresos - retiros
  closing_counted integer,    -- conteo físico del cajero
  closing_diff integer,       -- closing_counted - closing_expected (puede ser negativo)
  closing_notes text,         -- obligatorio si |diff| > 0
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Movimientos de efectivo durante la sesión
CREATE TABLE public.cash_movement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.cash_session(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  -- 'income' = ingreso de efectivo, 'withdrawal' = retiro/gasto
  movement_type text NOT NULL CHECK (movement_type IN ('income', 'withdrawal')),
  amount integer NOT NULL CHECK (amount > 0),
  concept text NOT NULL,
  -- Referencia opcional a OT para trazabilidad
  work_order_id uuid REFERENCES public.work_order(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.user_profile(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Sesión activa por usuario (para imputar pagos de OTs a la caja correcta)
ALTER TABLE public.user_profile
  ADD COLUMN IF NOT EXISTS active_cash_session_id uuid REFERENCES public.cash_session(id) ON DELETE SET NULL;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cash_session_register ON public.cash_session(register_id);
CREATE INDEX IF NOT EXISTS idx_cash_session_tenant_status ON public.cash_session(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_cash_movement_session ON public.cash_movement(session_id);
CREATE INDEX IF NOT EXISTS idx_cash_movement_tenant ON public.cash_movement(tenant_id);
CREATE INDEX IF NOT EXISTS idx_user_profile_active_cash ON public.user_profile(active_cash_session_id) WHERE active_cash_session_id IS NOT NULL;

-- Audit log de eventos de caja (apertura, cierre, movimientos)
CREATE TABLE public.cash_event_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.cash_session(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_type text NOT NULL,         -- 'session_opened', 'session_closed', 'movement_added'
  description text NOT NULL,
  performed_by uuid REFERENCES public.user_profile(id) ON DELETE SET NULL,
  performed_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb
);

CREATE INDEX IF NOT EXISTS idx_cash_event_log_session ON public.cash_event_log(session_id);
CREATE INDEX IF NOT EXISTS idx_cash_event_log_tenant ON public.cash_event_log(tenant_id);

-- RLS
ALTER TABLE public.cash_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_movement ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_event_log ENABLE ROW LEVEL SECURITY;

-- AdminClient bypasses RLS; estas políticas protegen acceso directo
CREATE POLICY "cash_session_tenant" ON public.cash_session
  FOR ALL USING (tenant_id = get_tenant_id()) WITH CHECK (tenant_id = get_tenant_id());

CREATE POLICY "cash_movement_tenant" ON public.cash_movement
  FOR ALL USING (tenant_id = get_tenant_id()) WITH CHECK (tenant_id = get_tenant_id());

CREATE POLICY "cash_event_log_tenant" ON public.cash_event_log
  FOR ALL USING (tenant_id = get_tenant_id()) WITH CHECK (tenant_id = get_tenant_id());
