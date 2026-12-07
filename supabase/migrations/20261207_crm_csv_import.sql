-- Migration: CRM CSV Import — importador de prospectos desde CSV
-- Agrega columnas de deduplicación y RPC import_prospect

-- ─── 1. Columnas adicionales en crm.prospects ────────────────────────────────
ALTER TABLE crm.prospects
  ADD COLUMN IF NOT EXISTS import_batch TEXT;

-- dedupe_key: hash para detectar duplicados sin teléfono
ALTER TABLE crm.prospects
  ADD COLUMN IF NOT EXISTS dedupe_key TEXT
    GENERATED ALWAYS AS (
      lower(trim(business_name)) || '|' || lower(trim(coalesce(city, '')))
    ) STORED;

-- Índice único en phone (donde no sea NULL)
CREATE UNIQUE INDEX IF NOT EXISTS crm_prospects_phone_unique
  ON crm.prospects(phone)
  WHERE phone IS NOT NULL;

-- Índice único en dedupe_key (solo cuando no hay teléfono)
CREATE UNIQUE INDEX IF NOT EXISTS crm_prospects_dedupe_key_unique
  ON crm.prospects(dedupe_key)
  WHERE phone IS NULL;

-- ─── 2. RPC: importar un prospecto (upsert con deduplicación) ────────────────
CREATE OR REPLACE FUNCTION crm.import_prospect(
  p_business_name TEXT,
  p_contact_name  TEXT DEFAULT NULL,
  p_phone         TEXT DEFAULT NULL,
  p_city          TEXT DEFAULT NULL,
  p_state         TEXT DEFAULT NULL,
  p_segment       TEXT DEFAULT NULL,
  p_notes         TEXT DEFAULT NULL,
  p_source        TEXT DEFAULT 'csv',
  p_import_batch  TEXT DEFAULT NULL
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

  -- Normalizar teléfono
  v_phone := NULLIF(TRIM(p_phone), '');

  -- Verificar lista no contactar
  IF v_phone IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM crm.do_not_contact WHERE phone = v_phone
    ) INTO v_is_dnc;
  END IF;

  IF v_is_dnc THEN
    -- Insertar o actualizar con status no_contactar
    INSERT INTO crm.prospects (
      business_name, contact_name, phone, city, state,
      segment, notes, source, import_batch, status
    ) VALUES (
      p_business_name, p_contact_name, v_phone, p_city, p_state,
      p_segment, p_notes, p_source, p_import_batch, 'no_contactar'
    )
    ON CONFLICT (phone) WHERE phone IS NOT NULL
    DO UPDATE SET
      status       = 'no_contactar',
      import_batch = EXCLUDED.import_batch,
      updated_at   = now();
    RETURN 'dnc';
  END IF;

  -- Upsert con deduplicación por teléfono (si tiene)
  IF v_phone IS NOT NULL THEN
    INSERT INTO crm.prospects (
      business_name, contact_name, phone, city, state,
      segment, notes, source, import_batch
    ) VALUES (
      p_business_name, p_contact_name, v_phone, p_city, p_state,
      p_segment, p_notes, p_source, p_import_batch
    )
    ON CONFLICT (phone) WHERE phone IS NOT NULL
    DO UPDATE SET
      contact_name = COALESCE(EXCLUDED.contact_name, crm.prospects.contact_name),
      city         = COALESCE(EXCLUDED.city,         crm.prospects.city),
      state        = COALESCE(EXCLUDED.state,        crm.prospects.state),
      segment      = COALESCE(EXCLUDED.segment,      crm.prospects.segment),
      import_batch = EXCLUDED.import_batch,
      updated_at   = now();

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    -- xmax = 0 → insert; xmax != 0 → update
    SELECT CASE WHEN xmax::text = '0' THEN 'inserted' ELSE 'updated' END
    INTO v_result
    FROM crm.prospects
    WHERE phone = v_phone;
    RETURN v_result;
  END IF;

  -- Sin teléfono: deduplicar por dedupe_key
  BEGIN
    INSERT INTO crm.prospects (
      business_name, contact_name, city, state,
      segment, notes, source, import_batch
    ) VALUES (
      p_business_name, p_contact_name, p_city, p_state,
      p_segment, p_notes, p_source, p_import_batch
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
