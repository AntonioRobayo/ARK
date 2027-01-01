-- El vehículo gratis queda FIJO. El usuario lo elige una vez (por defecto, el vinculado hace más
-- tiempo) y tiene 7 días desde esa primera elección para corregirla. Después solo cambia si ese
-- vehículo se traspasa a otro dueño; pérdida total o venta sin traspaso las resuelve soporte.

-- Momento de la PRIMERA elección: las correcciones dentro de los 7 días no lo renuevan.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'portal_license'
                AND column_name = 'free_vehicle_changed_at') THEN
    ALTER TABLE public.portal_license RENAME COLUMN free_vehicle_changed_at TO free_vehicle_chosen_at;
  END IF;
END $$;

-- Vehículo gratis vigente: el elegido si sigue siendo suyo; si no, el vinculado hace más tiempo.
CREATE OR REPLACE FUNCTION public.portal_free_vehicle(p_user_id uuid, p_email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH cust AS (
    SELECT id FROM customer
     WHERE deleted_at IS NULL
       AND (app_user_id = p_user_id OR lower(email) = lower(p_email))
  ),
  owned AS (
    SELECT vc.vehicle_id AS vid, min(vc.created_at) AS linked_at
      FROM vehicle_customer vc JOIN cust ON cust.id = vc.customer_id
     GROUP BY vc.vehicle_id
  )
  SELECT COALESCE(
    (SELECT l.free_vehicle_id FROM portal_license l
      WHERE l.user_id = p_user_id AND l.free_vehicle_id IN (SELECT vid FROM owned)),
    (SELECT vid FROM owned ORDER BY linked_at, vid LIMIT 1)
  );
$$;

REVOKE ALL ON FUNCTION public.portal_free_vehicle(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_free_vehicle(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.portal_unlocked_vehicles(p_user_id uuid, p_email text)
RETURNS TABLE (vehicle_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH cust AS (
    SELECT id FROM customer
     WHERE deleted_at IS NULL
       AND (app_user_id = p_user_id OR lower(email) = lower(p_email))
  ),
  owned AS (
    SELECT vc.vehicle_id AS vid, min(vc.created_at) AS linked_at
      FROM vehicle_customer vc JOIN cust ON cust.id = vc.customer_id
     GROUP BY vc.vehicle_id
  ),
  lic AS (
    SELECT CASE WHEN status = 'active'
                  OR (status IN ('past_due', 'cancelled') AND current_period_end > now())
                THEN paid_slots ELSE 0 END AS slots
      FROM portal_license WHERE user_id = p_user_id
  ),
  free AS (
    SELECT portal_free_vehicle(p_user_id, p_email) AS vid
  ),
  extra AS (
    SELECT o.vid, row_number() OVER (ORDER BY o.linked_at, o.vid) AS rn
      FROM owned o
     WHERE o.vid IS DISTINCT FROM (SELECT vid FROM free)
  )
  SELECT vid FROM free WHERE vid IS NOT NULL
  UNION ALL
  SELECT vid FROM extra WHERE rn <= COALESCE((SELECT slots FROM lic), 0);
$$;

-- Traspaso: si sale el vehículo gratis del vendedor, el siguiente queda gratis DE FORMA FIJA.
-- Así, si el vehículo vuelve por un traspaso de regreso, entra como adicional y no sirve para alternar.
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
  was_free boolean;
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

  was_free := portal_free_vehicle(t.from_user_id, t.from_email) IS NOT DISTINCT FROM t.vehicle_id;

  DELETE FROM vehicle_customer WHERE vehicle_id = t.vehicle_id AND customer_id = ANY(seller_ids);
  INSERT INTO vehicle_customer (vehicle_id, customer_id) VALUES (t.vehicle_id, buyer_id)
  ON CONFLICT (vehicle_id, customer_id) DO NOTHING;

  -- Se fija el nuevo gratis y se reabre una elección (con sus 7 días de corrección)
  IF was_free THEN
    INSERT INTO portal_license (user_id, free_vehicle_id, free_vehicle_chosen_at)
    VALUES (t.from_user_id, portal_free_vehicle(t.from_user_id, t.from_email), NULL)
    ON CONFLICT (user_id) DO UPDATE
      SET free_vehicle_id = EXCLUDED.free_vehicle_id,
          free_vehicle_chosen_at = NULL,
          updated_at = now();
  END IF;

  UPDATE vehicle_service_record SET owner_user_id = p_user_id
   WHERE vehicle_id = t.vehicle_id AND owner_user_id = t.from_user_id;

  UPDATE vehicle_transfer SET status = 'accepted', responded_at = now() WHERE id = t.id;
  RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.accept_vehicle_transfer(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_vehicle_transfer(uuid, uuid) TO service_role;
