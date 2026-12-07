-- Migration: CRM Prospecting — módulo de prospectos para superadmin
-- Esquema separado `crm` para aislar tablas del CRM del resto del sistema

-- ─── 0. Esquema ──────────────────────────────────────────────────────────────
CREATE SCHEMA IF NOT EXISTS crm;

-- ─── 1. Función auxiliar de autorización ─────────────────────────────────────
CREATE OR REPLACE FUNCTION crm.is_super_admin()
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profile
    WHERE id = auth.uid()
      AND is_platform_admin = true
  )
$$;

-- ─── 2. Tabla crm.prospects ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm.prospects (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name TEXT NOT NULL,
  contact_name  TEXT,
  phone         TEXT,
  city          TEXT,
  state         TEXT,
  segment       TEXT CHECK (segment IN (
    'restaurante','gastrobar_bar','hotel','campestre_eventos'
  )),
  status        TEXT NOT NULL DEFAULT 'nuevo' CHECK (status IN (
    'nuevo','contactado','pendiente_seguimiento','seguimiento_enviado',
    'respondio','interesado','demo_agendada','en_prueba','cliente',
    'no_interesado','cerrado_sin_respuesta','no_contactar'
  )),
  assigned_to   UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  next_contact  DATE,
  source        TEXT,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS crm_prospects_status_idx        ON crm.prospects(status);
CREATE INDEX IF NOT EXISTS crm_prospects_next_contact_idx  ON crm.prospects(next_contact);
CREATE INDEX IF NOT EXISTS crm_prospects_assigned_to_idx   ON crm.prospects(assigned_to);

-- ─── 3. Tabla crm.prospect_events ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm.prospect_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id UUID NOT NULL REFERENCES crm.prospects(id) ON DELETE CASCADE,
  actor_id    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event       TEXT NOT NULL,
  note        TEXT,
  from_status TEXT,
  to_status   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS crm_prospect_events_prospect_id_idx ON crm.prospect_events(prospect_id);

-- ─── 4. Tabla crm.message_templates ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm.message_templates (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── 5. Tabla crm.do_not_contact ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm.do_not_contact (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone       TEXT UNIQUE NOT NULL,
  reason      TEXT,
  added_by    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── 6. Trigger updated_at ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION crm.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS crm_prospects_updated_at ON crm.prospects;
CREATE TRIGGER crm_prospects_updated_at
  BEFORE UPDATE ON crm.prospects
  FOR EACH ROW EXECUTE FUNCTION crm.set_updated_at();

DROP TRIGGER IF EXISTS crm_templates_updated_at ON crm.message_templates;
CREATE TRIGGER crm_templates_updated_at
  BEFORE UPDATE ON crm.message_templates
  FOR EACH ROW EXECUTE FUNCTION crm.set_updated_at();

-- ─── 7. Trigger audit de status en prospects ─────────────────────────────────
CREATE OR REPLACE FUNCTION crm.log_prospect_status_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO crm.prospect_events (prospect_id, actor_id, event, from_status, to_status)
    VALUES (NEW.id, auth.uid(), 'status_change', OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS crm_prospects_status_audit ON crm.prospects;
CREATE TRIGGER crm_prospects_status_audit
  BEFORE UPDATE ON crm.prospects
  FOR EACH ROW EXECUTE FUNCTION crm.log_prospect_status_change();

-- ─── 8. RLS ──────────────────────────────────────────────────────────────────
ALTER TABLE crm.prospects         ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.prospect_events   ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.message_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.do_not_contact    ENABLE ROW LEVEL SECURITY;

-- Solo superadmins pueden leer/escribir en el esquema crm
CREATE POLICY "superadmin_all_prospects" ON crm.prospects
  FOR ALL USING (crm.is_super_admin()) WITH CHECK (crm.is_super_admin());

CREATE POLICY "superadmin_all_events" ON crm.prospect_events
  FOR ALL USING (crm.is_super_admin()) WITH CHECK (crm.is_super_admin());

CREATE POLICY "superadmin_all_templates" ON crm.message_templates
  FOR ALL USING (crm.is_super_admin()) WITH CHECK (crm.is_super_admin());

CREATE POLICY "superadmin_all_dnc" ON crm.do_not_contact
  FOR ALL USING (crm.is_super_admin()) WITH CHECK (crm.is_super_admin());

-- ─── 9. GRANTs ───────────────────────────────────────────────────────────────
GRANT USAGE ON SCHEMA crm TO authenticated;
GRANT ALL ON crm.prospects         TO authenticated;
GRANT ALL ON crm.prospect_events   TO authenticated;
GRANT ALL ON crm.message_templates TO authenticated;
GRANT ALL ON crm.do_not_contact    TO authenticated;

-- ─── 10. Vista cola del día ───────────────────────────────────────────────────
CREATE OR REPLACE VIEW crm.v_queue_today
  WITH (security_invoker = on)
AS
SELECT
  p.id,
  p.business_name,
  p.contact_name,
  p.phone,
  p.city,
  p.state,
  p.segment,
  p.status,
  p.assigned_to,
  p.next_contact,
  p.notes,
  TRIM(COALESCE(up.first_name, '') || ' ' || COALESCE(up.last_name, '')) AS assigned_name
FROM crm.prospects p
LEFT JOIN public.user_profile up ON up.id = p.assigned_to
WHERE p.status NOT IN ('cliente','no_interesado','cerrado_sin_respuesta','no_contactar')
  AND (p.next_contact IS NULL OR p.next_contact <= CURRENT_DATE);

GRANT SELECT ON crm.v_queue_today TO authenticated;

-- ─── 11. Vista embudo (una fila, columnas nombradas) ─────────────────────────
CREATE OR REPLACE VIEW crm.v_funnel
  WITH (security_invoker = on)
AS
SELECT
  COUNT(*) FILTER (WHERE status IN ('contactado','pendiente_seguimiento','seguimiento_enviado','respondio')) AS contactados,
  COUNT(*) FILTER (WHERE status = 'respondio')       AS respondio,
  COUNT(*) FILTER (WHERE status = 'interesado')      AS interesados,
  COUNT(*) FILTER (WHERE status = 'demo_agendada')   AS demos,
  COUNT(*) FILTER (WHERE status = 'cliente')         AS clientes
FROM crm.prospects;

GRANT SELECT ON crm.v_funnel TO authenticated;

-- ─── 12. RPC: registrar intento de contacto ───────────────────────────────────
CREATE OR REPLACE FUNCTION crm.rpc_log_attempt(
  p_prospect_id UUID,
  p_note        TEXT DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF NOT crm.is_super_admin() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  INSERT INTO crm.prospect_events (prospect_id, actor_id, event, note, from_status, to_status)
  VALUES (p_prospect_id, auth.uid(), 'attempt', p_note, NULL, NULL);

  UPDATE crm.prospects
  SET status = CASE
    WHEN status = 'nuevo' THEN 'contactado'
    ELSE status
  END,
  updated_at = now()
  WHERE id = p_prospect_id;
END;
$$;

-- ─── 13. RPC: registrar resultado ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION crm.rpc_log_outcome(
  p_prospect_id UUID,
  p_outcome     TEXT,
  p_note        TEXT DEFAULT NULL,
  p_next_date   DATE DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_old_status TEXT;
BEGIN
  IF NOT crm.is_super_admin() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT status INTO v_old_status FROM crm.prospects WHERE id = p_prospect_id;

  UPDATE crm.prospects
  SET status      = p_outcome,
      next_contact = p_next_date,
      updated_at  = now()
  WHERE id = p_prospect_id;

  INSERT INTO crm.prospect_events (prospect_id, actor_id, event, note, from_status, to_status)
  VALUES (p_prospect_id, auth.uid(), 'outcome', p_note, v_old_status, p_outcome);
END;
$$;

-- ─── 14. RPC: generar mensaje WhatsApp ───────────────────────────────────────
CREATE OR REPLACE FUNCTION crm.rpc_whatsapp_message(
  p_prospect_id  UUID,
  p_template_id  UUID
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_template TEXT;
  v_prospect crm.prospects%ROWTYPE;
BEGIN
  IF NOT crm.is_super_admin() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT body INTO v_template FROM crm.message_templates WHERE id = p_template_id;
  SELECT * INTO v_prospect FROM crm.prospects WHERE id = p_prospect_id;

  v_template := REPLACE(v_template, '{nombre}',    COALESCE(v_prospect.contact_name, v_prospect.business_name));
  v_template := REPLACE(v_template, '{municipio}', COALESCE(v_prospect.city, ''));

  -- Variables de precio se resuelven en el frontend contra license_plan
  RETURN v_template;
END;
$$;
