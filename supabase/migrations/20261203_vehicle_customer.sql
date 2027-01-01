-- Many-to-many association between vehicles (global) and customers (per-tenant)
-- Allows the portal to show a vehicle across multiple talleres without losing history

CREATE TABLE IF NOT EXISTS vehicle_customer (
  id         uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  vehicle_id uuid NOT NULL REFERENCES vehicle(id)  ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customer(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE (vehicle_id, customer_id)
);

CREATE INDEX IF NOT EXISTS vehicle_customer_customer_idx ON vehicle_customer(customer_id);
CREATE INDEX IF NOT EXISTS vehicle_customer_vehicle_idx  ON vehicle_customer(vehicle_id);

-- RLS: direct access limited to the user's tenant customers (portal uses adminClient)
ALTER TABLE vehicle_customer ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_read_vehicle_customer"
  ON vehicle_customer FOR SELECT TO authenticated
  USING (customer_id IN (SELECT id FROM customer WHERE tenant_id = get_tenant_id()));

-- Backfill from current vehicle.customer_id so existing data is covered
INSERT INTO vehicle_customer (vehicle_id, customer_id)
SELECT id, customer_id
FROM vehicle
WHERE customer_id IS NOT NULL
ON CONFLICT (vehicle_id, customer_id) DO NOTHING;
