'use server'

import { createClient } from '@/lib/supabase/server'
import { authorizeOnApproval } from '@/lib/authorizeOnApproval'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { checkPermission } from '@/lib/permissions'
import { getSiteUrl } from '@/lib/siteUrl'
import { getActorTenant, getOwnedQuotation, getOwnedWorkOrder, isUuid } from '@/lib/tenant-guard'

export async function upsertQuotation(formData: FormData) {
  // El taller sale del perfil del usuario; el tenant_id del formulario se ignora.
  const actor = await getActorTenant()
  if (!actor) return

  const adminClient = createAdminClient()
  const quotationId = formData.get('quotation_id') as string | null
  const notes = (formData.get('notes') as string)?.trim() || null

  const ot = await getOwnedWorkOrder(adminClient, formData.get('work_order_id'), actor.tenantId)
  if (!ot) return
  const workOrderId = ot.id

  if (!quotationId) {
    const { count } = await adminClient
      .from('quotation')
      .select('id', { count: 'exact', head: true })
      .eq('work_order_id', workOrderId)
      .eq('tenant_id', actor.tenantId)
    const seq = (count ?? 0) + 1
    const quotationNumber = `${ot.number}-COT-${seq}`
    await adminClient.from('quotation').insert({
      tenant_id: actor.tenantId,
      work_order_id: workOrderId,
      number: quotationNumber,
      status: 'draft',
      subtotal: 0,
      tax_amount: 0,
      discount_amount: 0,
      total: 0,
      notes,
      created_by: actor.userId,
    })
  } else {
    const quotation = await getOwnedQuotation(adminClient, quotationId, actor.tenantId)
    if (!quotation || quotation.work_order_id !== workOrderId) return
    await adminClient.from('quotation').update({ notes }).eq('id', quotation.id).eq('tenant_id', actor.tenantId)
  }

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/work-orders/${workOrderId}/quotation`)
}

export async function addQuotationItem(formData: FormData) {
  const actor = await getActorTenant()
  if (!actor) return

  const adminClient = createAdminClient()
  const quotation = await getOwnedQuotation(adminClient, formData.get('quotation_id'), actor.tenantId)
  if (!quotation) return
  const quotationId   = quotation.id
  const workOrderId   = quotation.work_order_id as string
  const description   = (formData.get('description') as string).trim()
  const brand         = (formData.get('brand') as string)?.trim() || null
  const reference     = (formData.get('reference') as string)?.trim() || null
  const quantity      = Number(formData.get('quantity') ?? 1)
  const unitPrice     = Number(formData.get('unit_price') ?? 0)
  const itemType      = (formData.get('item_type') as string) || 'service'
  const taxRateSnapshot = Number(formData.get('tax_rate') ?? 0)
  const discountPct   = Number(formData.get('discount_pct') ?? 0)
  const currentTotal  = Number(formData.get('current_total') ?? 0)
  let inventoryItemId = (formData.get('inventory_item_id') as string) || null

  if (unitPrice <= 0 || quantity <= 0) return

  // El hallazgo debe ser de este taller y de la misma orden; si no, se ignora el vínculo.
  let findingId = (formData.get('finding_id') as string) || null
  if (findingId) {
    const { data: finding } = isUuid(findingId)
      ? await adminClient.from('work_order_finding').select('id').eq('id', findingId).eq('tenant_id', actor.tenantId).eq('work_order_id', workOrderId).maybeSingle()
      : { data: null }
    if (!finding) findingId = null
  }

  // El ítem de inventario debe ser del mismo taller; si no, se ignora el vínculo.
  if (inventoryItemId) {
    const { data: invItem } = isUuid(inventoryItemId)
      ? await adminClient.from('inventory_item').select('id').eq('id', inventoryItemId).eq('tenant_id', actor.tenantId).maybeSingle()
      : { data: null }
    if (!invItem) inventoryItemId = null
  }

  const subtotalBeforeDiscount = quantity * unitPrice
  const discountAmount = subtotalBeforeDiscount * (discountPct / 100)
  const subtotalAfterDiscount = subtotalBeforeDiscount - discountAmount
  const taxAmount = subtotalAfterDiscount * (taxRateSnapshot / 100)
  const subtotal = subtotalAfterDiscount + taxAmount
  const newTotal = currentTotal + subtotal

  // Insert item + update totals in parallel — no need to SELECT all items to recalc
  await Promise.all([
    adminClient.from('quotation_item').insert({
      quotation_id: quotationId,
      description,
      brand,
      reference,
      quantity,
      unit_price: unitPrice,
      item_type: itemType,
      tax_rate_snapshot: taxRateSnapshot,
      discount_pct: discountPct,
      subtotal,
      authorization_status: 'approved',
      is_customer_supplied: false,
      ...(inventoryItemId ? { inventory_item_id: inventoryItemId } : {}),
      ...(findingId ? { finding_id: findingId } : {}),
    }),
    adminClient.from('quotation').update({ subtotal: newTotal, total: newTotal }).eq('id', quotationId).eq('tenant_id', actor.tenantId),
  ])

  revalidatePath(`/work-orders/${workOrderId}/quotation`)
}

export async function removeQuotationItem(formData: FormData) {
  const actor = await getActorTenant()
  if (!actor) return

  const adminClient = createAdminClient()
  const quotation = await getOwnedQuotation(adminClient, formData.get('quotation_id'), actor.tenantId)
  if (!quotation) return
  const quotationId  = quotation.id
  const workOrderId  = quotation.work_order_id as string
  const itemId       = formData.get('item_id') as string
  if (!isUuid(itemId)) return
  const itemSubtotal = Number(formData.get('item_subtotal') ?? 0)
  const currentTotal = Number(formData.get('current_total') ?? 0)
  const newTotal     = Math.max(0, currentTotal - itemSubtotal)

  // Delete item + update totals in parallel
  await Promise.all([
    adminClient.from('quotation_item').delete().eq('id', itemId).eq('quotation_id', quotationId),
    adminClient.from('quotation').update({ subtotal: newTotal, total: newTotal }).eq('id', quotationId).eq('tenant_id', actor.tenantId),
  ])

  revalidatePath(`/work-orders/${workOrderId}/quotation`)
}

const MANUAL_QUOTATION_STATUSES = ['sent', 'approved', 'rejected']

export async function changeQuotationStatus(formData: FormData) {
  const actor = await getActorTenant()
  if (!actor) return
  const user = { id: actor.userId }

  const adminClient = createAdminClient()
  const ownedQuotation = await getOwnedQuotation(adminClient, formData.get('quotation_id'), actor.tenantId)
  if (!ownedQuotation) return
  const quotationId = ownedQuotation.id
  const workOrderId = ownedQuotation.work_order_id as string
  const newStatus = formData.get('status') as string
  if (!MANUAL_QUOTATION_STATUSES.includes(newStatus)) return

  const responseToken = newStatus === 'sent' ? crypto.randomUUID() : undefined
  const update: Record<string, any> = { status: newStatus }
  if (newStatus === 'approved') update.approved_at = new Date().toISOString()
  if (newStatus === 'sent') {
    update.sent_at = new Date().toISOString()
    update.response_token = responseToken
  }

  await adminClient.from('quotation').update(update).eq('id', quotationId).eq('tenant_id', actor.tenantId)

  if (newStatus === 'approved') await authorizeOnApproval(adminClient, workOrderId, user.id)

  if (newStatus === 'sent') {
    const { data: sent } = await adminClient.from('quotation').select('tenant_id, number').eq('id', quotationId).single()
    if (sent) {
      await adminClient.from('tenant_audit_log').insert({
        tenant_id: sent.tenant_id,
        event: 'quotation.sent',
        actor_id: user.id,
        details: { work_order_id: workOrderId, quotation_id: quotationId, quotation_number: sent.number },
      })
    }
  }

  // Send quotation email when marking as sent
  if (newStatus === 'sent') {
    void (async () => {
      try {
        const { data: quotation } = await adminClient
          .from('quotation')
          .select(`number, subtotal, tax_amount, discount_amount, total,
            quotation_item(id, description, quantity, unit_price, subtotal, item_type, tax_rate_snapshot),
            work_order:work_order_id(number, tenant_id,
              customer:customer_id(first_name, last_name, email),
              vehicle:vehicle_id(plate, brand, model, year))`)
          .eq('id', quotationId)
          .single()

        if (!quotation) return
        const wo = Array.isArray(quotation.work_order) ? quotation.work_order[0] : quotation.work_order as any
        const customer = Array.isArray(wo?.customer) ? wo.customer[0] : wo?.customer
        const vehicle = Array.isArray(wo?.vehicle) ? wo.vehicle[0] : wo?.vehicle
        if (!customer?.email) return

        const { data: tenant } = await adminClient.from('tenants').select('name, settings').eq('id', wo.tenant_id).single()
        const tenantSettings = (tenant?.settings ?? {}) as Record<string, string>
        const base = getSiteUrl()

        const { sendQuotationEmail } = await import('@/lib/email')
        await sendQuotationEmail({
          to: customer.email,
          customerName: `${customer.first_name} ${customer.last_name}`,
          workshopName: tenant?.name ?? 'ARK Workshop',
          workshopLogoUrl: tenantSettings.logo_url,
          termsAndConditions: tenantSettings.terms_and_conditions,
          respondUrl: responseToken ? `${base}/quotation/respond/${responseToken}` : undefined,
          otNumber: String(wo.number),
          quotationNumber: String(quotation.number),
          vehiclePlate: vehicle?.plate ?? '',
          vehicleLabel: [vehicle?.brand, vehicle?.model, vehicle?.year].filter(Boolean).join(' '),
          items: (quotation.quotation_item ?? []).map((i: any) => ({
            description: i.description,
            quantity: i.quantity,
            unitPrice: i.unit_price,
            taxRate: i.tax_rate_snapshot ?? 0,
            subtotal: i.subtotal,
            itemType: i.item_type,
          })),
          subtotal: quotation.subtotal ?? 0,
          taxAmount: quotation.tax_amount ?? 0,
          discountAmount: quotation.discount_amount ?? 0,
          total: quotation.total ?? 0,
        })
      } catch { /* email failure should not block status change */ }
    })()
  }

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/work-orders/${workOrderId}/quotation`)
  if (newStatus === 'sent') redirect(`/work-orders/${workOrderId}/quotation?sent=1`)
}

export async function releaseReservation(formData: FormData) {
  const canRelease = await checkPermission('inventory.release_reservations')
  if (!canRelease) return

  const actor = await getActorTenant()
  if (!actor) return
  const user = { id: actor.userId }

  const adminClient = createAdminClient()
  const reservationId = formData.get('reservation_id') as string
  if (!isUuid(reservationId)) return

  const { data: reservation } = await adminClient
    .from('inventory_reservation')
    .select('id, item_id, quantity_reserved, tenant_id, work_order_id, inventory_item:item_id(name)')
    .eq('id', reservationId)
    .eq('tenant_id', actor.tenantId)
    .eq('status', 'active')
    .single()

  if (!reservation) return
  const workOrderId = (reservation.work_order_id as string | null)
    ?? (await getOwnedWorkOrder(adminClient, formData.get('work_order_id'), actor.tenantId))?.id
  if (!workOrderId) return

  const itemName = (Array.isArray(reservation.inventory_item)
    ? reservation.inventory_item[0]
    : reservation.inventory_item as any)?.name ?? 'ítem'
  const totalReserved = Number(reservation.quantity_reserved)
  const releaseQtyRaw = Number(formData.get('release_qty') || totalReserved)
  const releaseQty = Math.min(Math.max(releaseQtyRaw, 0.01), totalReserved)
  const isFullRelease = releaseQty >= totalReserved

  const { data: stockRow } = await adminClient
    .from('inventory_stock')
    .select('id, quantity_reserved')
    .eq('item_id', reservation.item_id)
    .eq('tenant_id', reservation.tenant_id)
    .limit(1)
    .single()

  await Promise.all([
    isFullRelease
      ? adminClient.from('inventory_reservation').update({ status: 'released' }).eq('id', reservationId)
      : adminClient.from('inventory_reservation').update({ quantity_reserved: totalReserved - releaseQty }).eq('id', reservationId),
    stockRow
      ? adminClient.from('inventory_stock')
          .update({ quantity_reserved: Math.max(0, (stockRow.quantity_reserved ?? 0) - releaseQty) })
          .eq('id', stockRow.id)
      : Promise.resolve(),
  ])

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     reservation.tenant_id,
    work_order_id: workOrderId,
    event_type:    'reservation_released',
    description:   isFullRelease
      ? `Reserva liberada: ${itemName} × ${releaseQty}`
      : `Reserva parcialmente liberada: ${itemName} × ${releaseQty} (quedan ${totalReserved - releaseQty})`,
    performed_by:  user.id,
    metadata: {
      reservation_id:    reservationId,
      item_id:           reservation.item_id,
      quantity_released: releaseQty,
      quantity_remaining: isFullRelease ? 0 : totalReserved - releaseQty,
      partial: !isFullRelease,
    },
  })

  revalidatePath(`/work-orders/${workOrderId}/quotation`)
  revalidatePath(`/inventory/${reservation.item_id}`)
}

