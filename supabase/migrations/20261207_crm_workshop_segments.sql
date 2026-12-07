-- Migration: CRM workshop segments + address column
-- Reemplaza el CHECK constraint de segmentos (copiado de DA Resto)
-- por los tipos reales de talleres: autos, motos, bicicletas

-- ─── 1. Eliminar CHECK constraint anterior y crear el correcto ────────────────
ALTER TABLE crm.prospects
  DROP CONSTRAINT IF EXISTS prospects_segment_check;

ALTER TABLE crm.prospects
  ADD CONSTRAINT prospects_segment_check
    CHECK (segment IN ('autos', 'motos', 'bicicletas', 'otros'));

-- ─── 2. Agregar columna address ───────────────────────────────────────────────
ALTER TABLE crm.prospects
  ADD COLUMN IF NOT EXISTS address TEXT;

-- ─── 3. Actualizar RPC import_prospect para incluir address ──────────────────
CREATE OR REPLACE FUNCTION crm.import_prospect(
  p_business_name TEXT,
  p_contact_name  TEXT DEFAULT NULL,
  p_phone         TEXT DEFAULT NULL,
  p_city          TEXT DEFAULT NULL,
  p_state         TEXT DEFAULT NULL,
  p_segment       TEXT DEFAULT NULL,
  p_notes         TEXT DEFAULT NULL,
  p_source        TEXT DEFAULT 'csv',
  p_import_batch  TEXT DEFAULT NULL,
  p_address       TEXT DEFAULT NULL
)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_phone      TEXT;
  v_is_dnc     BOOLEAN := FALSE;
  v_result     TEXT;
  v_rows       BIGINT;
BEGIN
  IF NOT crm.is_super_admin() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Normalizar teléfono: quitar espacios y caracteres no numéricos excepto +
  v_phone := NULLIF(REGEXP_REPLACE(TRIM(COALESCE(p_phone, '')), '\s+', '', 'g'), '');

  -- Verificar lista no contactar
  IF v_phone IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM crm.do_not_contact WHERE phone = v_phone
    ) INTO v_is_dnc;
  END IF;

  IF v_is_dnc THEN
    INSERT INTO crm.prospects (
      business_name, contact_name, phone, city, state,
      segment, notes, source, import_batch, status, address
    ) VALUES (
      p_business_name, p_contact_name, v_phone, p_city, p_state,
      p_segment, p_notes, p_source, p_import_batch, 'no_contactar', p_address
    )
    ON CONFLICT (phone) WHERE phone IS NOT NULL
    DO UPDATE SET
      status       = 'no_contactar',
      import_batch = EXCLUDED.import_batch,
      updated_at   = now();
    RETURN 'dnc';
  END IF;

  IF v_phone IS NOT NULL THEN
    INSERT INTO crm.prospects (
      business_name, contact_name, phone, city, state,
      segment, notes, source, import_batch, address
    ) VALUES (
      p_business_name, p_contact_name, v_phone, p_city, p_state,
      p_segment, p_notes, p_source, p_import_batch, p_address
    )
    ON CONFLICT (phone) WHERE phone IS NOT NULL
    DO UPDATE SET
      contact_name = COALESCE(EXCLUDED.contact_name, crm.prospects.contact_name),
      city         = COALESCE(EXCLUDED.city,         crm.prospects.city),
      state        = COALESCE(EXCLUDED.state,        crm.prospects.state),
      segment      = COALESCE(EXCLUDED.segment,      crm.prospects.segment),
      address      = COALESCE(EXCLUDED.address,      crm.prospects.address),
      import_batch = EXCLUDED.import_batch,
      updated_at   = now();

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    SELECT CASE WHEN xmax::text = '0' THEN 'inserted' ELSE 'updated' END
    INTO v_result
    FROM crm.prospects
    WHERE phone = v_phone;
    RETURN v_result;
  END IF;

  BEGIN
    INSERT INTO crm.prospects (
      business_name, contact_name, city, state,
      segment, notes, source, import_batch, address
    ) VALUES (
      p_business_name, p_contact_name, p_city, p_state,
      p_segment, p_notes, p_source, p_import_batch, p_address
    )
    ON CONFLICT (dedupe_key) WHERE phone IS NULL
    DO UPDATE SET
      import_batch = EXCLUDED.import_batch,
      updated_at   = now();

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN 'inserted';
  EXCEPTION WHEN unique_violation THEN
    RETURN 'skipped_dup';
  END;
END;
$$;

GRANT EXECUTE ON FUNCTION crm.import_prospect TO authenticated;
