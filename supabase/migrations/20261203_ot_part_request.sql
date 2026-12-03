-- Migration: OT Part Request — solicitudes de repuestos ad-hoc por mecánico
-- Run in Supabase Dashboard → SQL Editor

CREATE TABLE IF NOT EXISTS ot_part_request (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  work_order_id    UUID NOT NULL,
  item_id          UUID REFERENCES inventory_item(id) ON DELETE RESTRICT,
  item_name_free   TEXT NULL,         -- repuesto no catalogado (texto libre)
  quantity         NUMERIC NOT NULL DEFAULT 1 CHECK (quantity > 0),
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','dispatched','rejected')),
  requested_by     UUID NOT NULL REFERENCES auth.users(id),
  ot_assignment_id UUID REFERENCES ot_assignment(id) ON DELETE SET NULL,
  notes            TEXT NULL,
  dispatched_by    UUID REFERENCES auth.users(id),
  dispatched_at    TIMESTAMPTZ NULL,
  rejected_by      UUID REFERENCES auth.users(id),
  rejected_at      TIMESTAMPTZ NULL,
  rejected_reason  TEXT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ot_part_request_tenant_wo
  ON ot_part_request (tenant_id, work_order_id);

CREATE INDEX IF NOT EXISTS idx_ot_part_request_status
  ON ot_part_request (tenant_id, status)
  WHERE status = 'pending';

ALTER TABLE ot_part_request ENABLE ROW LEVEL SECURITY;
