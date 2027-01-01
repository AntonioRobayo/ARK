-- Licencia de usuario final del portal: el primer vehículo es gratis; los adicionales
-- se desbloquean con cupos pagos (paid_slots). El precio y la pasarela se conectan después:
-- por ahora solo existe la estructura y las reglas de bloqueo.
-- RLS activo sin políticas: solo el servidor del portal (service role) lee y escribe.
CREATE TABLE IF NOT EXISTS public.portal_license (
  user_id                 uuid PRIMARY KEY,
  free_vehicle_id         uuid REFERENCES public.vehicle(id) ON DELETE SET NULL,
  free_vehicle_changed_at timestamptz,
  paid_slots              int  NOT NULL DEFAULT 0 CHECK (paid_slots >= 0),
  status                  text NOT NULL DEFAULT 'none'
                          CHECK (status IN ('none', 'active', 'past_due', 'cancelled')),
  mp_preapproval_id       text,
  current_period_end      timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.portal_license ENABLE ROW LEVEL SECURITY;

-- Vehículos del usuario con historial, alertas y registros habilitados.
--   1 gratis: el elegido por el usuario; si no eligió (o ya no es suyo), el vinculado hace más tiempo.
--   + hasta paid_slots más, en orden de vinculación, mientras la licencia esté vigente.
-- Un vehículo recibido por traspaso se vincula en ese momento, así que cuenta como adicional.
-- Las OTs, cotizaciones y aprobaciones nunca dependen de esta función.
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
    SELECT free_vehicle_id,
           CASE WHEN status = 'active'
                  OR (status IN ('past_due', 'cancelled') AND current_period_end > now())
                THEN paid_slots ELSE 0 END AS slots
      FROM portal_license WHERE user_id = p_user_id
  ),
  free AS (
    SELECT COALESCE(
      (SELECT free_vehicle_id FROM lic WHERE free_vehicle_id IN (SELECT vid FROM owned)),
      (SELECT vid FROM owned ORDER BY linked_at, vid LIMIT 1)
    ) AS vid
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

REVOKE ALL ON FUNCTION public.portal_unlocked_vehicles(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_unlocked_vehicles(uuid, text) TO service_role;
