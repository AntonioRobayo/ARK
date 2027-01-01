-- Maintenance records written by the vehicle owner (work done outside ARK workshops).
-- RLS is on with no policies: only the portal server (service role) reads or writes them.
CREATE TABLE IF NOT EXISTS public.vehicle_service_record (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id    uuid NOT NULL REFERENCES public.vehicle(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  performed_at  date NOT NULL,
  title         text NOT NULL,
  shop_name     text,
  mileage       int CHECK (mileage > 0),
  total_cost    numeric CHECK (total_cost >= 0),
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vehicle_service_record_vehicle_idx
  ON public.vehicle_service_record(vehicle_id, performed_at DESC);

CREATE TABLE IF NOT EXISTS public.vehicle_service_record_item (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id   uuid NOT NULL REFERENCES public.vehicle_service_record(id) ON DELETE CASCADE,
  position    int NOT NULL DEFAULT 0,
  description text NOT NULL,
  brand       text,
  reference   text,
  quantity    numeric CHECK (quantity > 0),
  unit_cost   numeric CHECK (unit_cost >= 0)
);

CREATE INDEX IF NOT EXISTS vehicle_service_record_item_record_idx
  ON public.vehicle_service_record_item(record_id);

ALTER TABLE public.vehicle_service_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_service_record_item ENABLE ROW LEVEL SECURITY;

-- Mileage written together with a record disappears when the record is deleted
ALTER TABLE public.vehicle_mileage_log
  ADD COLUMN IF NOT EXISTS service_record_id uuid
  REFERENCES public.vehicle_service_record(id) ON DELETE CASCADE;
