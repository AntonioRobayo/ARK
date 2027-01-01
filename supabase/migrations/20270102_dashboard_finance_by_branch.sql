-- Totales financieros del dashboard por sede.
-- collected  = pagos recibidos en el rango (payment.payment_date)
-- invoiced   = facturas emitidas en el rango (excluye borrador/cancelada/anulada)
-- receivable = saldo por cobrar actual (no depende del rango)
-- La sede sale de la OT asociada; pagos/facturas sin OT caen en branch_id NULL.
CREATE OR REPLACE FUNCTION public.dashboard_finance_by_branch(
  p_tenant uuid,
  p_from   timestamptz,
  p_to     timestamptz,
  p_branch uuid DEFAULT NULL
)
RETURNS TABLE (branch_id uuid, collected numeric, invoiced numeric, receivable numeric)
LANGUAGE sql
STABLE
AS $$
  SELECT t.branch_id,
         COALESCE(SUM(t.collected), 0),
         COALESCE(SUM(t.invoiced), 0),
         COALESCE(SUM(t.receivable), 0)
  FROM (
    SELECT wo.branch_id, p.amount AS collected, 0::numeric AS invoiced, 0::numeric AS receivable
    FROM public.payment p
    LEFT JOIN public.work_order wo ON wo.id = p.work_order_id
    WHERE p.tenant_id = p_tenant
      AND p.payment_date >= p_from AND p.payment_date < p_to
      AND (p_branch IS NULL OR wo.branch_id = p_branch)

    UNION ALL

    SELECT wo.branch_id, 0::numeric, i.total, 0::numeric
    FROM public.invoice i
    LEFT JOIN public.work_order wo ON wo.id = i.work_order_id
    WHERE i.tenant_id = p_tenant
      AND i.created_at >= p_from AND i.created_at < p_to
      AND i.status NOT IN ('draft', 'cancelled', 'void')
      AND (p_branch IS NULL OR wo.branch_id = p_branch)

    UNION ALL

    SELECT wo.branch_id, 0::numeric, 0::numeric, (i.total - COALESCE(i.paid_amount, 0))
    FROM public.invoice i
    LEFT JOIN public.work_order wo ON wo.id = i.work_order_id
    WHERE i.tenant_id = p_tenant
      AND i.status IN ('issued', 'partially_paid')
      AND (p_branch IS NULL OR wo.branch_id = p_branch)
  ) t
  GROUP BY t.branch_id;
$$;

REVOKE ALL ON FUNCTION public.dashboard_finance_by_branch(uuid, timestamptz, timestamptz, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_finance_by_branch(uuid, timestamptz, timestamptz, uuid) TO service_role;
