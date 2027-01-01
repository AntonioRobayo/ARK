-- Security phase 0: scope direct (non-admin) access to tenant data.
-- Portal and cross-tenant reads use the admin client, which bypasses RLS.

DROP POLICY IF EXISTS "authenticated_read_vehicle_customer" ON public.vehicle_customer;
CREATE POLICY "authenticated_read_vehicle_customer" ON public.vehicle_customer
  FOR SELECT TO authenticated
  USING (customer_id IN (SELECT id FROM public.customer WHERE tenant_id = get_tenant_id()));

DROP POLICY IF EXISTS "authenticated_read_vehicle_mileage_log" ON public.vehicle_mileage_log;
CREATE POLICY "authenticated_read_vehicle_mileage_log" ON public.vehicle_mileage_log
  FOR SELECT TO authenticated
  USING (tenant_id = get_tenant_id());

ALTER TABLE public.work_order_area_phase ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "work_order_area_phase_tenant" ON public.work_order_area_phase;
CREATE POLICY "work_order_area_phase_tenant" ON public.work_order_area_phase
  FOR ALL USING (tenant_id = get_tenant_id()) WITH CHECK (tenant_id = get_tenant_id());
