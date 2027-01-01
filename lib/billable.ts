import type { createAdminClient } from '@/lib/supabase/admin'

export interface BillableItem {
  id: string
  description: string
  quantity: number
  unit_price: number
  discount_pct: number | null
  tax_rate_snapshot: number | null
  subtotal: number
  quotationNumber: string
}

export interface OrderInvoice {
  id: string
  number: string
  status: string
  total: number
  paid_amount: number
}

/**
 * What a work order can still invoice: the items of every approved quotation (additional work
 * comes as a new quotation), minus what the customer rejected and what is already on a live invoice.
 * The database function create_invoice_from_items applies the same rules.
 */
export async function getOrderBilling(
  admin: ReturnType<typeof createAdminClient>,
  workOrderId: string,
  tenantId: string,
) {
  const [{ data: quotations }, { data: invoiceRows }] = await Promise.all([
    admin.from('quotation')
      .select('number, quotation_item(id, description, quantity, unit_price, discount_pct, tax_rate_snapshot, subtotal, customer_response, authorization_status)')
      .eq('work_order_id', workOrderId)
      .eq('tenant_id', tenantId)
      .eq('status', 'approved')
      .order('created_at', { ascending: true }),
    admin.from('invoice')
      .select('id, number, status, total, paid_amount, invoice_line(quotation_item_id)')
      .eq('work_order_id', workOrderId)
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false }),
  ])

  const invoices = (invoiceRows ?? []) as (OrderInvoice & { invoice_line: { quotation_item_id: string | null }[] })[]
  const live = invoices.filter(i => i.status !== 'void' && i.status !== 'cancelled')
  const invoicedIds = new Set(live.flatMap(i => i.invoice_line.map(l => l.quotation_item_id)))

  const approved: BillableItem[] = (quotations ?? []).flatMap(q =>
    (q.quotation_item ?? [])
      .filter(i => i.customer_response !== 'rejected' && i.authorization_status !== 'rejected')
      .map(i => ({ ...i, subtotal: Number(i.subtotal ?? 0), quotationNumber: q.number as string }))
  )
  const pending = approved.filter(i => !invoicedIds.has(i.id))

  const sum = (values: number[]) => Math.round(values.reduce((s, v) => s + Number(v ?? 0), 0) * 100) / 100

  return {
    pending,
    liveInvoices: live,
    approvedTotal: sum(approved.map(i => i.subtotal)),
    pendingTotal: sum(pending.map(i => i.subtotal)),
    invoicedTotal: sum(live.map(i => i.total)),
    paidTotal: sum(live.map(i => i.paid_amount)),
  }
}
