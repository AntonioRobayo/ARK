'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { STATUS_TRANSITIONS } from '@/lib/work-order-utils'
import type { WorkOrderStatus } from '@/types/database'
import { getSiteUrl } from '@/lib/siteUrl'
import { getActorTenant, isUuid } from '@/lib/tenant-guard'

export async function changeStatus(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const otId    = formData.get('ot_id') as string
  const toStatus = formData.get('to_status') as WorkOrderStatus
  const reason  = (formData.get('reason') as string) || null

  const actor = await getActorTenant()
  if (!actor) redirect('/dashboard')

  // Verificar que la orden es del taller del usuario y que la transición es válida
  const { data: ot } = await adminClient
    .from('work_order')
    .select('status')
    .eq('id', otId)
    .eq('tenant_id', actor.tenantId)
    .single()

  if (!ot) redirect('/work-orders')

  // Double-submit: already in target state, redirect silently
  if (ot.status === toStatus) {
    redirect(`/work-orders/${otId}`)
  }

  const allowed = STATUS_TRANSITIONS[ot.status as WorkOrderStatus] ?? []
  if (!allowed.includes(toStatus)) {
    redirect(`/work-orders/${otId}?error=` + encodeURIComponent(`Transición no permitida: ${ot.status} → ${toStatus}`))
  }

  // Require an approved quotation before marking as authorized
  if (toStatus === 'authorized') {
    const { data: approvedQuote } = await adminClient
      .from('quotation')
      .select('id')
      .eq('work_order_id', otId)
      .eq('status', 'approved')
      .limit(1)
      .maybeSingle()
    if (!approvedQuote) {
      redirect(`/work-orders/${otId}?error=` + encodeURIComponent('Debe existir una cotización aprobada antes de marcar el trabajo como aprobado'))
    }
  }

  // Actualizar estado
  const updateData: Record<string, unknown> = { status: toStatus }
  if (toStatus === 'cancelled')              updateData.cancelled_at = new Date().toISOString()
  if (toStatus === 'closed')                 updateData.closed_at    = new Date().toISOString()
  if (toStatus === 'delivered_with_balance' || toStatus === 'closed') {
    updateData.delivered_at = new Date().toISOString()
  }

  // Update + status log in parallel (both need ot.status, independent of each other)
  const [{ error }] = await Promise.all([
    adminClient.from('work_order').update(updateData).eq('id', otId),
    adminClient.from('work_order_status_log').insert({
      work_order_id: otId,
      from_status:   ot.status,
      to_status:     toStatus,
      changed_by:    user.id,
      reason,
    }),
  ])

  if (error) {
    redirect(`/work-orders/${otId}?error=` + encodeURIComponent(error.message))
  }

  // Cuando se inicia diagnóstico, arrancar el timer de la fase de Diagnóstico si hay técnico asignado
  if (toStatus === 'in_diagnosis') {
    const { data: profile } = await adminClient
      .from('user_profile')
      .select('tenant_id')
      .eq('id', user.id)
      .single()

    const tenantId = profile?.tenant_id
    if (tenantId) {
      const now = new Date().toISOString()
      const { data: diagPhase } = await adminClient
        .from('work_order_area_phase')
        .select('id, area_id, assigned_to_id')
        .eq('work_order_id', otId)
        .eq('status', 'in_progress')
        .not('assigned_to_id', 'is', null)
        .maybeSingle()

      if (diagPhase?.assigned_to_id) {
        // Verificar que no haya ya una sesión activa para esta asignación
        const { data: existingAssignment } = await adminClient
          .from('ot_assignment')
          .select('id')
          .eq('work_order_id', otId)
          .eq('area_id', diagPhase.area_id)
          .eq('technician_id', diagPhase.assigned_to_id)
          .eq('status', 'in_progress')
          .maybeSingle()

        if (!existingAssignment) {
          const { data: newAssignment } = await adminClient
            .from('ot_assignment')
            .insert({
              tenant_id:     tenantId,
              work_order_id: otId,
              area_id:       diagPhase.area_id,
              technician_id: diagPhase.assigned_to_id,
              assigned_by:   user.id,
              status:        'in_progress',
              started_at:    now,
            })
            .select('id')
            .single()

          if (newAssignment) {
            await Promise.all([
              adminClient.from('ot_work_session').insert({
                tenant_id:        tenantId,
                ot_assignment_id: newAssignment.id,
                started_at:       now,
              }),
              adminClient.from('work_order_event_log').insert({
                tenant_id:     tenantId,
                work_order_id: otId,
                event_type:    'work_session_started',
                description:   'Sesión de diagnóstico iniciada',
                performed_by:  user.id,
                metadata: {
                  phase_id:      diagPhase.id,
                  area_id:       diagPhase.area_id,
                  assignment_id: newAssignment.id,
                  technician_id: diagPhase.assigned_to_id,
                  session_start: now,
                },
              }),
            ])
          }
        }
      }
    }

    revalidatePath('/taller')
  }

  // Email de cierre al cliente
  if (toStatus === 'closed' || toStatus === 'delivered_with_balance') {
    void (async () => {
      try {
        const { data: fullOt } = await adminClient
          .from('work_order')
          .select(`
            number, tenant_id,
            customer:customer_id(first_name, last_name, email),
            vehicle:vehicle_id(plate, brand, model, year)
          `)
          .eq('id', otId).single()
        if (!fullOt) return
        const customer = Array.isArray(fullOt.customer) ? fullOt.customer[0] : fullOt.customer
        const vehicle  = Array.isArray(fullOt.vehicle)  ? fullOt.vehicle[0]  : fullOt.vehicle
        if (!customer?.email) return

        const [{ data: tenant }, { data: quotation }, { data: customerParts }, { data: photos }, { data: invoices }] =
          await Promise.all([
            adminClient.from('tenants').select('name, settings').eq('id', fullOt.tenant_id).single(),
            adminClient.from('quotation').select('quotation_item(description, quantity, unit_price, subtotal)').eq('work_order_id', otId).eq('status', 'approved').order('created_at', { ascending: false }).limit(1).maybeSingle(),
            adminClient.from('work_order_customer_part').select('description, quantity, condition, notes').eq('work_order_id', otId),
            adminClient.from('work_order_drive_attachment').select('drive_thumb_url, original_name').eq('work_order_id', otId).in('section', ['trabajo', 'entrega']).limit(6),
            adminClient.from('invoice').select('total, paid_amount').eq('work_order_id', otId).not('status', 'in', '(void,cancelled)'),
          ])

        const tenantSettings = (tenant?.settings ?? {}) as Record<string, string>
        const { sendOtClosedEmail } = await import('@/lib/email')
        await sendOtClosedEmail({
          to: customer.email,
          customerName: `${customer.first_name} ${customer.last_name}`,
          workshopName: tenant?.name ?? 'ARK Workshop',
          workshopLogoUrl: tenantSettings.logo_url,
          otNumber: String(fullOt.number),
          vehiclePlate: vehicle?.plate ?? '',
          vehicleLabel: [vehicle?.brand, vehicle?.model, vehicle?.year].filter(Boolean).join(' '),
          services: (quotation?.quotation_item ?? []).map((i: any) => ({
            description: i.description, quantity: i.quantity,
            unitPrice: i.unit_price, subtotal: i.subtotal,
          })),
          customerParts: (customerParts ?? []).map(p => ({
            description: p.description, quantity: p.quantity,
            condition: p.condition, notes: p.notes,
          })),
          photos: (photos ?? []).map(p => ({ thumbUrl: p.drive_thumb_url, name: p.original_name })),
          totalAmount: invoices?.length
            ? invoices.reduce((s, i) => s + Number(i.total ?? 0), 0)
            : (quotation?.quotation_item ?? []).reduce((s: number, i: any) => s + (i.subtotal ?? 0), 0),
          paidAmount:  (invoices ?? []).reduce((s, i) => s + Number(i.paid_amount ?? 0), 0),
        })
      } catch { /* email failure should not block status change */ }
    })()
  }

  // Email de listo para retirar al cliente
  if (toStatus === 'ready_for_delivery') {
    void (async () => {
      try {
        const { data: fullOt } = await adminClient
          .from('work_order')
          .select(`number, tenant_id, customer:customer_id(first_name, last_name, email), vehicle:vehicle_id(plate)`)
          .eq('id', otId).single()
        if (!fullOt) return
        const customer = Array.isArray(fullOt.customer) ? fullOt.customer[0] : fullOt.customer
        const vehicle  = Array.isArray(fullOt.vehicle)  ? fullOt.vehicle[0]  : fullOt.vehicle
        if (!customer?.email) return
        const { data: tenant } = await adminClient.from('tenants').select('name').eq('id', fullOt.tenant_id).single()
        const { sendOtStatusEmail } = await import('@/lib/email')
        await sendOtStatusEmail({
          to:          customer.email,
          customerName: `${customer.first_name} ${customer.last_name ?? ''}`.trim(),
          otNumber:    String(fullOt.number),
          status:      '¡Listo para retirar! 🎉',
          vehiclePlate: vehicle?.plate ?? '',
          notes:       reason ?? undefined,
        })
      } catch { /* email failure should not block status change */ }
    })()
  }

  // Auto-release active inventory reservations on OT cancel
  if (toStatus === 'cancelled') {
    void (async () => {
      try {
        const { data: activeReservations } = await adminClient
          .from('inventory_reservation')
          .select('id, item_id, quantity_reserved, location_id, tenant_id, inventory_item:item_id(name)')
          .eq('work_order_id', otId)
          .eq('status', 'active')

        if (!activeReservations?.length) return

        for (const r of activeReservations) {
          const itemName = (Array.isArray(r.inventory_item) ? r.inventory_item[0] : r.inventory_item as any)?.name ?? 'ítem'
          const qty = Number(r.quantity_reserved)
          const { data: stockRow } = await adminClient
            .from('inventory_stock')
            .select('id, quantity_reserved')
            .eq('item_id', r.item_id)
            .eq('tenant_id', r.tenant_id)
            .eq('location_id', r.location_id)
            .maybeSingle()

          await Promise.all([
            adminClient.from('inventory_reservation')
              .update({ status: 'released' })
              .eq('id', r.id),
            stockRow
              ? adminClient.from('inventory_stock')
                  .update({ quantity_reserved: Math.max(0, Number(stockRow.quantity_reserved) - qty) })
                  .eq('id', stockRow.id)
              : Promise.resolve(),
            adminClient.from('work_order_event_log').insert({
              tenant_id:     r.tenant_id,
              work_order_id: otId,
              event_type:    'reservation_released',
              description:   `Reserva liberada (OT cancelada): ${itemName} × ${qty}`,
              performed_by:  user.id,
              metadata:      { reservation_id: r.id, item_id: r.item_id, quantity_released: qty, reason: 'ot_cancelled' },
            }),
          ])
        }
      } catch { /* reservation release failure should not block status change */ }
    })()
  }

  // Email de cancelación al cliente
  if (toStatus === 'cancelled') {
    void (async () => {
      try {
        const { data: fullOt } = await adminClient
          .from('work_order')
          .select(`number, tenant_id, customer:customer_id(first_name, last_name, email), vehicle:vehicle_id(plate)`)
          .eq('id', otId).single()
        if (!fullOt) return
        const customer = Array.isArray(fullOt.customer) ? fullOt.customer[0] : fullOt.customer
        const vehicle  = Array.isArray(fullOt.vehicle)  ? fullOt.vehicle[0]  : fullOt.vehicle
        if (!customer?.email) return
        const { data: tenant } = await adminClient.from('tenants').select('name, settings').eq('id', fullOt.tenant_id).single()
        const tenantSettings = (tenant?.settings ?? {}) as Record<string, string>
        const { sendOtCancelledEmail } = await import('@/lib/email')
        await sendOtCancelledEmail({
          to:              customer.email,
          customerName:    `${customer.first_name} ${customer.last_name ?? ''}`.trim(),
          workshopName:    tenant?.name ?? 'ARK Workshop',
          workshopLogoUrl: tenantSettings.logo_url,
          otNumber:        String(fullOt.number),
          vehiclePlate:    vehicle?.plate ?? '',
          reason,
        })
      } catch { /* email failure should not block status change */ }
    })()
  }

  revalidatePath('/work-orders')
  redirect(`/work-orders/${otId}`)
}

// ─── Repuestos del cliente ────────────────────────────────────────────────────

export async function addCustomerPart(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const admin = createAdminClient()
  const otId       = formData.get('ot_id') as string
  const description = (formData.get('description') as string)?.trim()
  const quantity    = parseInt(formData.get('quantity') as string) || 1
  const condition   = (formData.get('condition') as string) || 'new'
  const notes       = (formData.get('notes') as string)?.trim() || null

  if (!description || !otId) redirect(`/work-orders/${otId ?? ''}?error=part_empty`)

  const actor = await getActorTenant()
  if (!actor) redirect('/dashboard')
  const tenantId = actor.tenantId
  const { data: ownedOt } = isUuid(otId)
    ? await admin.from('work_order').select('id').eq('id', otId).eq('tenant_id', tenantId).maybeSingle()
    : { data: null }
  if (!ownedOt) redirect('/work-orders')

  await admin.from('work_order_customer_part').insert({
    work_order_id: otId,
    tenant_id:     tenantId,
    description,
    quantity,
    condition,
    notes,
    created_by: user.id,
  })

  // Audit log is non-critical — don't block the response
  void admin.from('tenant_audit_log').insert({
    tenant_id: tenantId,
    event:     'customer_part.added',
    actor_id:  user.id,
    details:   { work_order_id: otId, description, quantity, condition },
  })

  revalidatePath(`/work-orders/${otId}`)
}

// ─── Hallazgos de diagnóstico ─────────────────────────────────────────────────

export async function addFinding(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const admin = createAdminClient()
  const otId = formData.get('ot_id') as string
  const description = (formData.get('description') as string)?.trim()
  const severity = (formData.get('severity') as string) || 'moderate'

  if (!description || !otId) redirect(`/work-orders/${otId}?error=finding_empty`)

  const actor = await getActorTenant()
  if (!actor) redirect('/dashboard')
  const { data: ot } = await admin.from('work_order').select('tenant_id').eq('id', otId).eq('tenant_id', actor.tenantId).single()
  if (!ot) redirect('/work-orders')

  await admin.from('work_order_finding').insert({
    work_order_id: otId,
    tenant_id: ot.tenant_id,
    description,
    severity,
    created_by: user.id,
  })

  await admin.from('tenant_audit_log').insert({
    tenant_id: ot.tenant_id,
    event: 'finding.added',
    actor_id: user.id,
    details: { work_order_id: otId, description, severity },
  })

  revalidatePath(`/work-orders/${otId}`)
}

export async function deleteFinding(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const admin = createAdminClient()
  const findingId = formData.get('finding_id') as string
  const otId      = formData.get('ot_id') as string

  const actor = await getActorTenant()
  if (!actor) redirect('/dashboard')

  // Only allow deleting pending findings of this tenant
  const { data: finding } = await admin.from('work_order_finding').select('status').eq('id', findingId).eq('tenant_id', actor.tenantId).single()
  if (!finding || finding.status !== 'pending') redirect(`/work-orders/${otId}?error=finding_locked`)

  await admin.from('work_order_finding').delete().eq('id', findingId).eq('tenant_id', actor.tenantId)
  revalidatePath(`/work-orders/${otId}`)
}

export async function updateFinding(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const admin = createAdminClient()
  const findingId  = formData.get('finding_id') as string
  const otId       = formData.get('ot_id') as string
  const description = (formData.get('description') as string)?.trim()
  const severity   = formData.get('severity') as string

  if (!description) redirect(`/work-orders/${otId}?error=finding_empty`)

  const actor = await getActorTenant()
  if (!actor) redirect('/dashboard')

  const { data: finding } = await admin.from('work_order_finding').select('status').eq('id', findingId).eq('tenant_id', actor.tenantId).single()
  if (!finding || finding.status !== 'pending') redirect(`/work-orders/${otId}?error=finding_locked`)

  await admin.from('work_order_finding').update({ description, severity }).eq('id', findingId).eq('tenant_id', actor.tenantId)
  revalidatePath(`/work-orders/${otId}`)
}

export async function setFindingResolved(formData: FormData) {
  const actor = await getActorTenant()
  if (!actor) redirect('/dashboard')

  const admin = createAdminClient()
  const resolved = formData.get('resolved') === '1'
  const { data: finding } = await admin.from('work_order_finding')
    .update({ resolved_at: resolved ? new Date().toISOString() : null, resolved_by: resolved ? actor.userId : null })
    .eq('id', formData.get('finding_id') as string)
    .eq('tenant_id', actor.tenantId)
    .select('work_order_id, description')
    .maybeSingle()
  if (!finding) return

  await admin.from('tenant_audit_log').insert({
    tenant_id: actor.tenantId,
    event: resolved ? 'finding.resolved' : 'finding.reopened',
    actor_id: actor.userId,
    details: { work_order_id: finding.work_order_id, description: finding.description },
  })

  revalidatePath(`/work-orders/${finding.work_order_id}`)
}

export async function notifyReception(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const otId = formData.get('ot_id') as string
  const admin = createAdminClient()

  const actor = await getActorTenant()
  if (!actor) redirect('/dashboard')

  const { data: ot } = await admin
    .from('work_order')
    .select(`
      id, number, reception_notes, estimated_delivery_at, tenant_id,
      customer:customer_id(first_name, last_name, email),
      vehicle:vehicle_id(id, plate, brand, model, year),
      technician:technician_id(first_name, last_name)
    `)
    .eq('id', otId)
    .eq('tenant_id', actor.tenantId)
    .single()

  if (!ot) redirect('/work-orders')

  const customer = Array.isArray(ot.customer) ? ot.customer[0] : ot.customer as any
  if (!customer?.email) redirect(`/work-orders/${otId}?error=no_customer_email`)

  const vehicle    = Array.isArray(ot.vehicle)    ? ot.vehicle[0]    : ot.vehicle    as any
  const technician = Array.isArray(ot.technician) ? ot.technician[0] : ot.technician as any

  const [{ data: tenant }, { data: custodyRows }, { data: allPhotos }, { data: customerParts }] = await Promise.all([
    admin.from('tenants').select('name, settings').eq('id', ot.tenant_id).single(),
    admin.from('custody_item').select('description, location').eq('work_order_id', otId),
    admin.from('work_order_drive_attachment').select('drive_thumb_url, original_name, section').eq('work_order_id', otId).in('section', ['recepcion', 'repuestos_cliente', 'custodia']),
    admin.from('work_order_customer_part').select('description, quantity, condition, notes').eq('work_order_id', otId),
  ])

  const tenantSettings = (tenant?.settings ?? {}) as Record<string, string>

  const { sendOtOpenedEmail } = await import('@/lib/email')
  await sendOtOpenedEmail({
    to: customer.email,
    customerName: `${customer.first_name} ${customer.last_name}`,
    workshopName: tenant?.name ?? 'ARK Workshop',
    workshopLogoUrl: tenantSettings.logo_url,
    otNumber: String(ot.number),
    vehiclePlate: vehicle?.plate ?? '',
    vehicleLabel: [vehicle?.brand, vehicle?.model, vehicle?.year].filter(Boolean).join(' '),
    receptionNotes: ot.reception_notes,
    estimatedDelivery: ot.estimated_delivery_at,
    technicianName: technician ? `${technician.first_name} ${technician.last_name ?? ''}` : null,
    photoSections: [
      { section: 'recepcion',         label: 'Fotos de recepción' },
      { section: 'repuestos_cliente', label: 'Fotos de repuestos' },
      { section: 'custodia',          label: 'Fotos de objetos en custodia' },
    ].map(({ section, label }) => ({
      label,
      photos: (allPhotos ?? []).filter((p: any) => p.section === section).map((p: any) => ({ thumbUrl: p.drive_thumb_url, name: p.original_name })),
    })).filter(s => s.photos.length > 0),
    customerParts: (customerParts ?? []).map((p: any) => ({ description: p.description, quantity: p.quantity, condition: p.condition, notes: p.notes })),
    custodyItems: (custodyRows ?? []).map((c: any) => ({ description: c.description, location: c.location })),
  })

  await admin.from('work_order').update({ reception_notified_at: new Date().toISOString() }).eq('id', otId)
  await admin.from('tenant_audit_log').insert({
    tenant_id: ot.tenant_id,
    event: 'work_order.reception_notified',
    actor_id: user.id,
    details: { work_order_id: otId },
  })

  revalidatePath(`/work-orders/${otId}`)
  redirect(`/work-orders/${otId}?reception_notified=1`)
}

export async function notifyCustomerFindings(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const otId = formData.get('ot_id') as string
  const admin = createAdminClient()

  const actor = await getActorTenant()
  if (!actor) redirect('/dashboard')

  const { data: ot } = await admin
    .from('work_order')
    .select('tenant_id, number, customer:customer_id(first_name, last_name, email), vehicle:vehicle_id(plate)')
    .eq('id', otId)
    .eq('tenant_id', actor.tenantId)
    .single()

  if (!ot) redirect('/work-orders')

  const customer = Array.isArray(ot.customer) ? ot.customer[0] : ot.customer
  const vehicle  = Array.isArray(ot.vehicle)  ? ot.vehicle[0]  : ot.vehicle

  if (!customer?.email) redirect(`/work-orders/${otId}?error=no_customer_email`)

  // Findings never sent, including any already added to a quotation
  const { data: findings } = await admin
    .from('work_order_finding')
    .select('id, description, severity')
    .eq('work_order_id', otId)
    .is('notified_at', null)
    .is('customer_response', null)
    .in('status', ['pending', 'quoted', 'quote_sent'])

  if (!findings || findings.length === 0) redirect(`/work-orders/${otId}?error=no_pending_findings`)

  // Generate one shared response token for this notification batch
  const token = crypto.randomUUID()
  const base = getSiteUrl()

  const [{ error: updateError }, { data: tenant }] = await Promise.all([
    admin.from('work_order_finding')
      .update({ status: 'notified', notified_at: new Date().toISOString(), response_token: token })
      .in('id', findings.map(f => f.id)),
    admin.from('tenants').select('name, settings').eq('id', ot.tenant_id).single(),
  ])

  if (updateError) {
    redirect(`/work-orders/${otId}?error=` + encodeURIComponent(updateError.message))
  }

  const tenantSettings = (tenant?.settings ?? {}) as Record<string, string>

  const { sendFindingNotificationEmail } = await import('@/lib/email')
  await sendFindingNotificationEmail({
    to: customer.email,
    customerName: `${customer.first_name} ${customer.last_name}`,
    workshopName: tenant?.name ?? 'ARK Workshop',
    workshopLogoUrl: tenantSettings.logo_url,
    otNumber: String(ot.number),
    vehiclePlate: vehicle?.plate ?? '',
    findings: findings.map(f => ({ description: f.description, severity: f.severity as 'minor' | 'moderate' | 'critical' })),
    respondUrl: `${base}/findings/respond/${token}`,
  })

  await admin.from('tenant_audit_log').insert({
    tenant_id: ot.tenant_id,
    event: 'finding.notified',
    actor_id: user.id,
    details: { work_order_id: otId, count: findings.length, token },
  })

  redirect(`/work-orders/${otId}?notified=1`)
}
