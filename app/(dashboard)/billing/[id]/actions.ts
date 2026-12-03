'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

export async function recordPayment(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) return

  const invoiceId = formData.get('invoice_id') as string
  const workOrderId = formData.get('work_order_id') as string
  const amount = Number(formData.get('amount') ?? 0)
  const paymentMethodId = (formData.get('payment_method_id') as string) || null
  const cashRegisterId = (formData.get('cash_register_id') as string) || null
  const reference = (formData.get('reference') as string)?.trim() || null
  const notes = (formData.get('notes') as string)?.trim() || null

  if (amount <= 0) {
    revalidatePath(`/billing/${invoiceId}`)
    return
  }

  await adminClient.from('payment').insert({
    tenant_id: profile.tenant_id,
    invoice_id: invoiceId,
    work_order_id: workOrderId,
    payment_method_id: paymentMethodId || null,
    cash_register_id: cashRegisterId || null,
    amount,
    reference,
    notes,
    received_by: user.id,
    payment_date: new Date().toISOString(),
    is_advance: false,
  })

  // Update invoice paid_amount and status
  const { data: invoice } = await adminClient
    .from('invoice').select('total, paid_amount').eq('id', invoiceId).single()

  if (invoice) {
    const newPaid = (invoice.paid_amount ?? 0) + amount
    const newStatus = newPaid >= invoice.total ? 'paid' : 'partially_paid'
    await adminClient.from('invoice').update({
      paid_amount: newPaid,
      status: newStatus,
      ...(newStatus === 'paid' ? { closed_at: new Date().toISOString() } : {}),
    }).eq('id', invoiceId)
  }

  revalidatePath(`/billing/${invoiceId}`)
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
  const selectedIds = formData.getAll('line_ids') as string[]
  if (!selectedIds.length) return { error: 'Selecciona al menos un ítem' }

  // Get API key
  const { data: tenant } = await adminClient
    .from('tenants').select('settings').eq('id', profile.tenant_id).single()
  const tenantSettings = (tenant?.settings ?? {}) as Record<string, string>
  const dafactApiKey = tenantSettings.dafact_api_key
  if (!dafactApiKey) return { error: 'DAFact no está configurado para este taller' }

  // Get invoice + selected lines + customer
  const { data: invoice } = await adminClient
    .from('invoice')
    .select(`
      id, number, due_at, notes,
      work_order:work_order_id(
        customer:customer_id(first_name, last_name, id_type, id_number, email)
      ),
      invoice_line(id, description, quantity, unit_price, tax_rate_snapshot)
    `)
    .eq('id', invoiceId)
    .eq('tenant_id', profile.tenant_id)
    .single()

  if (!invoice) return { error: 'Factura no encontrada' }

  const wo = Array.isArray(invoice.work_order) ? invoice.work_order[0] : invoice.work_order as any
  const customer = Array.isArray(wo?.customer) ? wo.customer[0] : wo?.customer as any
  if (!customer?.email || !customer?.id_number) return { error: 'El cliente no tiene email o número de documento' }

  const allLines = (invoice.invoice_line ?? []) as any[]
  const selectedLines = allLines.filter(l => selectedIds.includes(l.id))
  if (!selectedLines.length) return { error: 'No se encontraron los ítems seleccionados' }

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
      items: selectedLines.map(l => ({
        name: String(l.description),
        quantity: Number(l.quantity),
        unitPrice: Number(l.unit_price),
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
  const invoiceId = formData.get('invoice_id') as string
  await adminClient.from('invoice').update({ status: 'void' }).eq('id', invoiceId)
  revalidatePath(`/billing/${invoiceId}`)
}
