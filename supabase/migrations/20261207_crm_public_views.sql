-- Views públicas para exponer crm.* sin necesidad de schema routing

CREATE OR REPLACE VIEW public.crm_prospects
  WITH (security_invoker = on) AS
  SELECT * FROM crm.prospects;

CREATE OR REPLACE VIEW public.crm_message_templates
  WITH (security_invoker = on) AS
  SELECT * FROM crm.message_templates;

CREATE OR REPLACE VIEW public.crm_do_not_contact
  WITH (security_invoker = on) AS
  SELECT * FROM crm.do_not_contact;

CREATE OR REPLACE VIEW public.crm_prospect_events
  WITH (security_invoker = on) AS
  SELECT * FROM crm.prospect_events;

CREATE OR REPLACE VIEW public.crm_v_queue_today
  WITH (security_invoker = on) AS
  SELECT * FROM crm.v_queue_today;

CREATE OR REPLACE VIEW public.crm_v_funnel
  WITH (security_invoker = on) AS
  SELECT * FROM crm.v_funnel;

GRANT SELECT ON public.crm_prospects         TO authenticated;
GRANT SELECT ON public.crm_message_templates TO authenticated;
GRANT SELECT ON public.crm_do_not_contact    TO authenticated;
GRANT SELECT ON public.crm_prospect_events   TO authenticated;
GRANT SELECT ON public.crm_v_queue_today     TO authenticated;
GRANT SELECT ON public.crm_v_funnel          TO authenticated;
