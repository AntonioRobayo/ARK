-- Migration: OT Area Route — ruta secuencial de áreas por OT
-- Run in Supabase Dashboard → SQL Editor

-- ─── 1. Tabla ot_area_route ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ot_area_route (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  work_order_id   UUID NOT NULL,
  area_id         UUID NOT NULL REFERENCES workshop_area(id) ON DELETE RESTRICT,
  "order"         INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','done')),
  started_at      TIMESTAMPTZ,
  finished_at     TIMESTAMPTZ,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- índice para consultas por OT
CREATE INDEX IF NOT EXISTS ot_area_route_work_order_id_idx ON ot_area_route(work_order_id);
CREATE INDEX IF NOT EXISTS ot_area_route_tenant_id_idx ON ot_area_route(tenant_id);

-- ─── 2. FK nullable en ot_assignment → ot_area_route ────────────────────────
ALTER TABLE ot_assignment
  ADD COLUMN IF NOT EXISTS ot_area_route_id UUID REFERENCES ot_area_route(id) ON DELETE SET NULL;

-- ─── 3. Trigger updated_at en ot_area_route ─────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'ot_area_route_updated_at'
  ) THEN
    CREATE TRIGGER ot_area_route_updated_at
      BEFORE UPDATE ON ot_area_route
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  END IF;
END;
$$;
