-- Wrappers en public para que PostgREST los exponga sin necesidad de
-- agregar 'crm' a los schemas expuestos del dashboard

CREATE OR REPLACE FUNCTION public.crm_import_prospect(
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
) RETURNS TEXT LANGUAGE SQL SECURITY DEFINER AS $$
  SELECT crm.import_prospect(
    p_business_name, p_contact_name, p_phone, p_city, p_state,
    p_segment, p_notes, p_source, p_import_batch, p_address
  );
$$;

CREATE OR REPLACE FUNCTION public.crm_rpc_log_attempt(
  p_prospect_id UUID,
  p_note        TEXT DEFAULT NULL
) RETURNS VOID LANGUAGE SQL SECURITY DEFINER AS $$
  SELECT crm.rpc_log_attempt(p_prospect_id, p_note);
$$;

CREATE OR REPLACE FUNCTION public.crm_rpc_log_outcome(
  p_prospect_id UUID,
  p_outcome     TEXT,
  p_note        TEXT DEFAULT NULL,
  p_next_date   DATE DEFAULT NULL
) RETURNS VOID LANGUAGE SQL SECURITY DEFINER AS $$
  SELECT crm.rpc_log_outcome(p_prospect_id, p_outcome, p_note, p_next_date);
$$;

CREATE OR REPLACE FUNCTION public.crm_rpc_whatsapp_message(
  p_prospect_id  UUID,
  p_template_id  UUID
) RETURNS TEXT LANGUAGE SQL SECURITY DEFINER AS $$
  SELECT crm.rpc_whatsapp_message(p_prospect_id, p_template_id);
$$;

GRANT EXECUTE ON FUNCTION public.crm_import_prospect      TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_rpc_log_attempt      TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_rpc_log_outcome      TO authenticated;
GRANT EXECUTE ON FUNCTION public.crm_rpc_whatsapp_message TO authenticated;
