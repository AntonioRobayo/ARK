'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { checkPermission } from '@/lib/permissions'

export async function dispatchReservation(formData: FormData) {
  const canDispatch = await checkPermission('inventory.dispatch')
  if (!canDispatch) return

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const reservationId = formData.get('reservation_id') as string

  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) return
  const tenantId = profile.tenant_id

  const { data: reservation } = await adminClient
    .from('inventory_reservation')
    .select('id, item_id, quantity_reserved, tenant_id, location_id, work_order_id, inventory_item:item_id(name)')
    .eq('id', reservationId)
    .eq('tenant_id', tenantId)
    .eq('status', 'active')
    .single()

  if (!reservation) return

  const workOrderId = reservation.work_order_id as string

  const itemName = (Array.isArray(reservation.inventory_item)
    ? reservation.inventory_item[0]
    : reservation.inventory_item as any)?.name ?? 'ítem'
  const qty = Number(reservation.quantity_reserved)

  const { data: stockRow } = await adminClient
    .from('inventory_stock')
    .select('id, quantity_on_hand, quantity_reserved')
    .eq('item_id', reservation.item_id)
    .eq('tenant_id', reservation.tenant_id)
    .eq('location_id', reservation.location_id)
    .maybeSingle()

  await Promise.all([
    // Mark reservation as dispatched
    adminClient.from('inventory_reservation').update({
      status: 'dispatched',
      delivered_by: user.id,
      delivered_at: new Date().toISOString(),
    }).eq('id', reservationId),

    // Create movement record
    adminClient.from('inventory_movement').insert({
      tenant_id:      reservation.tenant_id,
      item_id:        reservation.item_id,
      location_id:    reservation.location_id,
      movement_type:  'dispatch',
      quantity:       -qty,
      reference_type: 'reservation',
      reference_id:   reservationId,
      work_order_id:  workOrderId,
      performed_by:   user.id,
      notes:          `Despacho a OT`,
    }),

    // Update stock: decrement both on_hand and reserved
    stockRow
      ? adminClient.from('inventory_stock').update({
          quantity_on_hand: Math.max(0, Number(stockRow.quantity_on_hand) - qty),
          quantity_reserved: Math.max(0, Number(stockRow.quantity_reserved) - qty),
        }).eq('id', stockRow.id)
      : Promise.resolve(),
  ])

  // Log event
  await adminClient.from('work_order_event_log').insert({
    tenant_id:     reservation.tenant_id,
    work_order_id: workOrderId,
    event_type:    'parts_dispatched',
    description:   `Repuesto despachado: ${itemName} × ${qty}`,
    performed_by:  user.id,
    metadata: {
      reservation_id: reservationId,
      item_id:        reservation.item_id,
      quantity:       qty,
    },
  })

  revalidatePath('/bodega')
  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/work-orders/${workOrderId}/quotation`)
  revalidatePath(`/inventory/${reservation.item_id}`)
}

export async function dispatchPartRequest(formData: FormData) {
  const canDispatch = await checkPermission('inventory.dispatch')
  if (!canDispatch) return

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const requestId = formData.get('request_id') as string

  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id')
    .eq('id', user.id)
    .single()
  if (!profile?.tenant_id) return
  const tenantId = profile.tenant_id

  const { data: req } = await adminClient
    .from('ot_part_request')
    .select('id, item_id, item_name_free, quantity, tenant_id, work_order_id, ot_assignment_id')
    .eq('id', requestId)
    .eq('tenant_id', tenantId)
    .eq('status', 'pending')
    .single()
  if (!req) return

  const workOrderId = req.work_order_id as string
  const qty = Number(req.quantity)

  let itemName = req.item_name_free ?? 'repuesto'
  let locationId: string | null = null

  if (req.item_id) {
    const [{ data: inv }, { data: stockRow }] = await Promise.all([
      adminClient.from('inventory_item').select('name').eq('id', req.item_id).single(),
      adminClient.from('inventory_stock')
        .select('id, quantity_on_hand, location_id')
        .eq('item_id', req.item_id)
        .eq('tenant_id', tenantId)
        .order('quantity_on_hand', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])
    if (inv) itemName = inv.name
    if (stockRow) {
      locationId = stockRow.location_id
      const newQty = Math.max(0, Number(stockRow.quantity_on_hand) - qty)
      await adminClient.from('inventory_stock')
        .update({ quantity_on_hand: newQty })
        .eq('id', stockRow.id)
    }
  }

  await Promise.all([
    adminClient.from('ot_part_request').update({
      status:        'dispatched',
      dispatched_by: user.id,
      dispatched_at: new Date().toISOString(),
    }).eq('id', requestId),

    req.item_id && locationId
      ? adminClient.from('inventory_movement').insert({
          tenant_id:      tenantId,
          item_id:        req.item_id,
          location_id:    locationId,
          movement_type:  'dispatch',
          quantity:       -qty,
          reference_type: 'part_request',
          reference_id:   requestId,
          work_order_id:  workOrderId,
          performed_by:   user.id,
          notes:          `Despacho a OT (solicitud ad-hoc)`,
        })
      : Promise.resolve(),
  ])

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     tenantId,
    work_order_id: workOrderId,
    event_type:    'parts_dispatched',
    description:   `Repuesto despachado (ad-hoc): ${itemName} × ${qty}`,
    performed_by:  user.id,
    metadata: {
      part_request_id:  requestId,
      item_id:          req.item_id,
      item_name:        itemName,
      quantity:         qty,
      ot_assignment_id: req.ot_assignment_id,
      planned:          false,
    },
  })

  revalidatePath('/bodega')
  revalidatePath(`/work-orders/${workOrderId}`)
  if (req.item_id) revalidatePath(`/inventory/${req.item_id}`)
}

export async function rejectPartRequest(formData: FormData) {
  const canDispatch = await checkPermission('inventory.dispatch')
  if (!canDispatch) return

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const requestId   = formData.get('request_id') as string
  const reason      = (formData.get('reason') as string)?.trim() || null

  const { data: profile } = await adminClient
    .from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) return
  const tenantId = profile.tenant_id

  const { data: req } = await adminClient
    .from('ot_part_request')
    .select('id, item_id, item_name_free, quantity, work_order_id')
    .eq('id', requestId)
    .eq('tenant_id', tenantId)
    .eq('status', 'pending')
    .single()
  if (!req) return

  const itemName = req.item_name_free ?? 'repuesto'
  const workOrderId = req.work_order_id as string

  await Promise.all([
    adminClient.from('ot_part_request').update({
      status:          'rejected',
      rejected_by:     user.id,
      rejected_at:     new Date().toISOString(),
      rejected_reason: reason,
    }).eq('id', requestId),

    adminClient.from('work_order_event_log').insert({
      tenant_id:     tenantId,
      work_order_id: workOrderId,
      event_type:    'part_request_rejected',
      description:   `Solicitud rechazada: ${itemName} × ${Number(req.quantity)}${reason ? ` — ${reason}` : ''}`,
      performed_by:  user.id,
      metadata:      { part_request_id: requestId, item_id: req.item_id, reason },
    }),
  ])

  revalidatePath('/bodega')
  revalidatePath(`/work-orders/${workOrderId}`)
}
