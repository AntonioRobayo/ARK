-- Tabla ot_work_session: cada fila es un intervalo de trabajo activo de un mecánico
CREATE TABLE IF NOT EXISTS ot_work_session (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  ot_assignment_id UUID NOT NULL REFERENCES ot_assignment(id) ON DELETE CASCADE,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at         TIMESTAMPTZ NULL,
  duration_minutes INT NULL,
  auto_closed      BOOLEAN NOT NULL DEFAULT false,
  notes            TEXT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_work_session_tenant_assignment
  ON ot_work_session (tenant_id, ot_assignment_id);

CREATE INDEX IF NOT EXISTS idx_work_session_open
  ON ot_work_session (ended_at)
  WHERE ended_at IS NULL;

-- Habilitar RLS (bypass via createAdminClient en el backend)
ALTER TABLE ot_work_session ENABLE ROW LEVEL SECURITY;

-- Agregar 'blocked' al CHECK constraint de ot_area_route.status
-- Primero eliminamos el constraint existente, luego lo recreamos
DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'ot_area_route'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%status%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE ot_area_route DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

ALTER TABLE ot_area_route
  ADD CONSTRAINT ot_area_route_status_check
  CHECK (status IN ('pending', 'active', 'done', 'blocked'));

-- Función para cerrar sesiones huérfanas (más de 8h sin ended_at)
CREATE OR REPLACE FUNCTION close_stale_work_sessions()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  closed_count INTEGER;
BEGIN
  WITH closed AS (
    UPDATE ot_work_session
    SET
      ended_at         = now(),
      duration_minutes = GREATEST(1, EXTRACT(EPOCH FROM (now() - started_at))::INT / 60),
      auto_closed      = true
    WHERE
      ended_at IS NULL
      AND started_at < now() - INTERVAL '8 hours'
    RETURNING id
  )
  SELECT COUNT(*) INTO closed_count FROM closed;

  RETURN closed_count;
END;
$$;
