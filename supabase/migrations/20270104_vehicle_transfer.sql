-- Hand a vehicle and its history over to a new owner's portal account.
-- RLS is on with no policies: only the portal server (service role) reads or writes.
CREATE TABLE IF NOT EXISTS public.vehicle_transfer (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id   uuid NOT NULL REFERENCES public.vehicle(id) ON DELETE CASCADE,
  from_user_id uuid NOT NULL,
  from_email   text NOT NULL,
  to_user_id   uuid NOT NULL,
  to_email     text NOT NULL,
  status       text NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS vehicle_transfer_one_pending
  ON public.vehicle_transfer(vehicle_id) WHERE status = 'pending';

ALTER TABLE public.vehicle_transfer ENABLE ROW LEVEL SECURITY;

-- Who wrote each owner record. Costs and notes stay visible only to the author
-- after the record moves to a new owner.
ALTER TABLE public.vehicle_service_record ADD COLUMN IF NOT EXISTS created_by_user_id uuid;
UPDATE public.vehicle_service_record SET created_by_user_id = owner_user_id WHERE created_by_user_id IS NULL;

-- Everything an accepted transfer changes happens in one transaction
CREATE OR REPLACE FUNCTION public.accept_vehicle_transfer(p_transfer_id uuid, p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.vehicle_transfer%ROWTYPE;
  seller_ids uuid[];
  buyer_id uuid;
BEGIN
  SELECT * INTO t FROM vehicle_transfer
   WHERE id = p_transfer_id AND to_user_id = p_user_id AND status = 'pending'
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;

  SELECT array_agg(id) INTO seller_ids FROM customer
   WHERE deleted_at IS NULL
     AND (app_user_id = t.from_user_id OR lower(email) = lower(t.from_email));

  IF NOT EXISTS (SELECT 1 FROM vehicle_customer
                  WHERE vehicle_id = t.vehicle_id AND customer_id = ANY(seller_ids)) THEN
    RETURN 'not_owner';
  END IF;

  IF EXISTS (SELECT 1 FROM work_order
              WHERE vehicle_id = t.vehicle_id
                AND status::text IN ('received','in_diagnosis','quotation_sent','awaiting_authorization',
                  'authorized','in_execution','blocked_parts','blocked_technician','blocked_customer',
                  'quality_control','ready_for_delivery')) THEN
    RETURN 'in_shop';
  END IF;

  SELECT id INTO buyer_id FROM customer
   WHERE deleted_at IS NULL AND lower(email) = lower(t.to_email)
   ORDER BY (app_user_id = p_user_id) DESC NULLS LAST, created_at DESC
   LIMIT 1;
  IF buyer_id IS NULL THEN RETURN 'no_customer'; END IF;

  DELETE FROM vehicle_customer WHERE vehicle_id = t.vehicle_id AND customer_id = ANY(seller_ids);
  INSERT INTO vehicle_customer (vehicle_id, customer_id) VALUES (t.vehicle_id, buyer_id)
  ON CONFLICT (vehicle_id, customer_id) DO NOTHING;

  UPDATE vehicle_service_record SET owner_user_id = p_user_id
   WHERE vehicle_id = t.vehicle_id AND owner_user_id = t.from_user_id;

  UPDATE vehicle_transfer SET status = 'accepted', responded_at = now() WHERE id = t.id;
  RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.accept_vehicle_transfer(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_vehicle_transfer(uuid, uuid) TO service_role;
