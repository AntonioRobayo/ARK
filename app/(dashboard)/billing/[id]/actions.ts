'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

export type PaymentState = { error?: string; warning?: string }

const PAYMENT_ERRORS = [
  'invoice_not_found', 'invoice_not_payable', 'invalid_amount',
  'amount_over_balance', 'method_required', 'register_not_found',
]

export async function recordPayment(_prev: PaymentState, formData: FormData): Promise<PaymentState> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) return { error: 'failed' }

  const invoiceId = formData.get('invoice_id') as string
  const paymentMethodId = (formData.get('payment_method_id') as string) || null
  if (!paymentMethodId) return { error: 'method_required' }

  const { data, error } = await adminClient.rpc('register_invoice_payment', {
    p_tenant_id: profile.tenant_id,
    p_user_id: user.id,
    p_invoice_id: invoiceId,
    p_amount: Number(formData.get('amount') ?? 0),
    p_payment_method_id: paymentMethodId,
    p_cash_register_id: (formData.get('cash_register_id') as string) || null,
    p_reference: (formData.get('reference') as string)?.trim() || null,
    p_notes: (formData.get('notes') as string)?.trim() || null,
  })

  if (error) return { error: PAYMENT_ERRORS.find(c => error.message.includes(c)) ?? 'failed' }

  revalidatePath(`/billing/${invoiceId}`)
  revalidatePath('/caja')
  return (data as { in_cash: boolean }).in_cash ? {} : { warning: 'notInCash' }
}

export async function emitToDafact(formData: FormData): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) return { error: 'Sin taller configurado' }

  const invoiceId = formData.get('invoice_id') as string

  // Get API key
  const { data: tenant } = await adminClient
    .from('tenants').select('settings').eq('id', profile.tenant_id).single()
  const tenantSettings = (tenant?.settings ?? {}) as Record<string, string>
  const dafactApiKey = tenantSettings.dafact_api_key
  if (!dafactApiKey) return { error: 'DAFact no está configurado para este taller' }

  // Get invoice + lines + customer
  const { data: invoice } = await adminClient
    .from('invoice')
    .select(`
      id, number, status, due_at, notes, dafact_cufe,
      work_order:work_order_id(
        customer:customer_id(first_name, last_name, id_type, id_number, email)
      ),
      invoice_line(description, quantity, unit_price, tax_rate_snapshot, discount_pct)
    `)
    .eq('id', invoiceId)
    .eq('tenant_id', profile.tenant_id)
    .single()

  if (!invoice) return { error: 'Factura no encontrada' }
  if (invoice.status === 'void') return { error: 'La factura está anulada' }
  if (invoice.dafact_cufe) return { error: 'La factura ya fue emitida' }

  const wo = Array.isArray(invoice.work_order) ? invoice.work_order[0] : invoice.work_order as any
  const customer = Array.isArray(wo?.customer) ? wo.customer[0] : wo?.customer as any
  if (!customer?.email || !customer?.id_number) return { error: 'El cliente no tiene email o número de documento' }

  const lines = (invoice.invoice_line ?? []) as any[]
  if (!lines.length) return { error: 'La factura no tiene ítems' }

  try {
    const { emitDafactInvoice, mapDocumentType } = await import('@/lib/dafact')

    const result = await emitDafactInvoice(dafactApiKey, {
      externalId: String(invoice.number),
      paymentMethod: invoice.due_at ? 'CREDITO' : 'CONTADO',
      ...(invoice.due_at ? { dueDate: (invoice.due_at as string).split('T')[0] } : {}),
      clientData: {
        name: `${customer.first_name} ${customer.last_name ?? ''}`.trim(),
        documentType: mapDocumentType(customer.id_type),
        documentNumber: String(customer.id_number),
        email: customer.email,
      },
      items: lines.map(l => ({
        name: String(l.description),
        quantity: Number(l.quantity),
        // DAFact has no discount field: send the price already discounted
        unitPrice: Math.round(Number(l.unit_price) * (100 - Number(l.discount_pct ?? 0))) / 100,
        taxRate: Number(l.tax_rate_snapshot ?? 0),
      })),
      ...(invoice.notes ? { notes: String(invoice.notes) } : {}),
    })

    await adminClient.from('invoice').update({
      dafact_id: result.id,
      dafact_cufe: result.cufe,
      dafact_consecutive: result.consecutive,
      dafact_status: result.status,
      dafact_pdf_url: result.pdfUrl ?? null,
      dafact_xml_url: result.xmlUrl ?? null,
      dafact_emitted_at: new Date().toISOString(),
    }).eq('id', invoiceId)
  } catch (e: any) {
    const msg = e?.dafact?.message ?? e?.message ?? 'Error al emitir'
    return { error: msg }
  }

  revalidatePath(`/billing/${invoiceId}`)
  return {}
}

export async function voidInvoice(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) return

  // An invoice already sent to DIAN needs a credit note: voiding it here would let its items be billed twice
  const invoiceId = formData.get('invoice_id') as string
  await adminClient.from('invoice').update({ status: 'void' })
    .eq('id', invoiceId)
    .eq('tenant_id', profile.tenant_id)
    .in('status', ['draft', 'issued', 'partially_paid'])
    .is('dafact_cufe', null)
  revalidatePath(`/billing/${invoiceId}`)
}
