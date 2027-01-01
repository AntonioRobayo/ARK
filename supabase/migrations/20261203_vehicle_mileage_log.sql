CREATE TABLE IF NOT EXISTS vehicle_mileage_log (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id     uuid NOT NULL REFERENCES vehicle(id) ON DELETE CASCADE,
  mileage        int  NOT NULL,
  recorded_at    timestamptz NOT NULL DEFAULT now(),
  source         text NOT NULL CHECK (source IN ('customer', 'workshop')),
  tenant_id      uuid REFERENCES tenants(id) ON DELETE SET NULL,
  work_order_id  uuid REFERENCES work_order(id) ON DELETE SET NULL,
  recorded_by    uuid REFERENCES user_profile(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vehicle_mileage_log_vehicle_idx
  ON vehicle_mileage_log(vehicle_id, recorded_at DESC);

ALTER TABLE vehicle_mileage_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_vehicle_mileage_log"
  ON vehicle_mileage_log FOR SELECT TO authenticated
  USING (tenant_id = get_tenant_id());
