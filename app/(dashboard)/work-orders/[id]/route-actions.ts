'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

const ROUTE_ROLES = ['owner', 'admin', 'shop_manager', 'technical_lead']

export async function addAreaToRoute(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const workOrderId = formData.get('work_order_id') as string
  const areaId      = formData.get('area_id') as string
  const notes       = (formData.get('notes') as string)?.trim() || null

  const { data: profile } = await adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single()
  if (!profile?.tenant_id) return
  if (!ROUTE_ROLES.includes(profile.role ?? '')) return

  // obtener el orden máximo actual para esta OT
  const { data: existing } = await adminClient
    .from('ot_area_route')
    .select('order')
    .eq('work_order_id', workOrderId)
    .eq('tenant_id', profile.tenant_id)
    .order('order', { ascending: false })
    .limit(1)

  const nextOrder = (existing?.[0]?.order ?? 0) + 1

  await adminClient.from('ot_area_route').insert({
    tenant_id:     profile.tenant_id,
    work_order_id: workOrderId,
    area_id:       areaId,
    order:         nextOrder,
    status:        'pending',
    notes,
  })

  revalidatePath(`/work-orders/${workOrderId}`)
}

export async function removeAreaFromRoute(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const routeId     = formData.get('route_id') as string
  const workOrderId = formData.get('work_order_id') as string

  const { data: profile } = await adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single()
  if (!profile?.tenant_id) return
  if (!ROUTE_ROLES.includes(profile.role ?? '')) return

  // solo se puede eliminar si está en pending
  const { data: route } = await adminClient
    .from('ot_area_route')
    .select('status')
    .eq('id', routeId)
    .eq('tenant_id', profile.tenant_id)
    .single()

  if (route?.status !== 'pending') return

  await adminClient.from('ot_area_route').delete().eq('id', routeId).eq('tenant_id', profile.tenant_id)

  revalidatePath(`/work-orders/${workOrderId}`)
}

export async function activateNextPhase(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const routeId     = formData.get('route_id') as string
  const workOrderId = formData.get('work_order_id') as string

  const { data: profile } = await adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single()
  if (!profile?.tenant_id) return
  if (!ROUTE_ROLES.includes(profile.role ?? '')) return

  // verificar que no haya otra fase activa
  const { count } = await adminClient
    .from('ot_area_route')
    .select('*', { count: 'exact', head: true })
    .eq('work_order_id', workOrderId)
    .eq('tenant_id', profile.tenant_id)
    .eq('status', 'active')

  if ((count ?? 0) > 0) return

  await adminClient.from('ot_area_route').update({
    status:     'active',
    started_at: new Date().toISOString(),
  }).eq('id', routeId).eq('tenant_id', profile.tenant_id)

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     profile.tenant_id,
    work_order_id: workOrderId,
    event_type:    'route_phase_activated',
    description:   'Fase de ruta activada',
    performed_by:  user.id,
    metadata: { route_id: routeId },
  })

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath('/taller')
}

export async function completePhase(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const routeId     = formData.get('route_id') as string
  const workOrderId = formData.get('work_order_id') as string
  const notes       = (formData.get('notes') as string)?.trim() || null

  const { data: profile } = await adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single()
  if (!profile?.tenant_id) return
  if (!ROUTE_ROLES.includes(profile.role ?? '')) return

  await adminClient.from('ot_area_route').update({
    status:      'done',
    finished_at: new Date().toISOString(),
    notes:       notes || undefined,
  }).eq('id', routeId).eq('tenant_id', profile.tenant_id).eq('status', 'active')

  // marcar asignaciones de esta fase como done automáticamente
  await adminClient.from('ot_assignment')
    .update({ status: 'done', finished_at: new Date().toISOString() })
    .eq('ot_area_route_id', routeId)
    .eq('tenant_id', profile.tenant_id)
    .neq('status', 'done')

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     profile.tenant_id,
    work_order_id: workOrderId,
    event_type:    'route_phase_completed',
    description:   'Fase de ruta completada',
    performed_by:  user.id,
    metadata: { route_id: routeId, notes },
  })

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath('/taller')
}

export async function blockPhase(routeId: string, workOrderId: string, reason?: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) return
  if (!ROUTE_ROLES.includes(profile.role ?? '')) return

  const { data: route } = await adminClient
    .from('ot_area_route')
    .select('status')
    .eq('id', routeId)
    .eq('tenant_id', profile.tenant_id)
    .single()

  if (route?.status !== 'active') return

  await adminClient.from('ot_area_route').update({
    status: 'blocked',
    notes:  reason || null,
  }).eq('id', routeId).eq('tenant_id', profile.tenant_id)

  // Cerrar sesiones activas de los assignments de esta fase
  const { data: assignments } = await adminClient
    .from('ot_assignment')
    .select('id')
    .eq('ot_area_route_id', routeId)
    .eq('tenant_id', profile.tenant_id)

  if (assignments && assignments.length > 0) {
    const assignmentIds = assignments.map(a => a.id)
    const now = new Date()
    const { data: openSessions } = await adminClient
      .from('ot_work_session')
      .select('id, started_at')
      .in('ot_assignment_id', assignmentIds)
      .eq('tenant_id', profile.tenant_id)
      .is('ended_at', null)

    await Promise.all((openSessions ?? []).map((session) => {
      const durationMinutes = Math.max(1, Math.floor(
        (now.getTime() - new Date(session.started_at).getTime()) / 60000
      ))
      return adminClient.from('ot_work_session').update({
        ended_at:         now.toISOString(),
        duration_minutes: durationMinutes,
        auto_closed:      true,
      }).eq('id', session.id).eq('tenant_id', profile.tenant_id)
    }))
  }

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     profile.tenant_id,
    work_order_id: workOrderId,
    event_type:    'route_phase_blocked',
    description:   reason ? `Fase bloqueada: ${reason}` : 'Fase bloqueada',
    performed_by:  user.id,
    metadata: { route_id: routeId, reason },
  })

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath('/taller')
}

export async function unblockPhase(routeId: string, workOrderId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) return
  if (!ROUTE_ROLES.includes(profile.role ?? '')) return

  const { data: route } = await adminClient
    .from('ot_area_route')
    .select('status')
    .eq('id', routeId)
    .eq('tenant_id', profile.tenant_id)
    .single()

  if (route?.status !== 'blocked') return

  await adminClient.from('ot_area_route').update({
    status: 'active',
    notes:  null,
  }).eq('id', routeId).eq('tenant_id', profile.tenant_id)

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     profile.tenant_id,
    work_order_id: workOrderId,
    event_type:    'route_phase_unblocked',
    description:   'Fase desbloqueada',
    performed_by:  user.id,
    metadata: { route_id: routeId },
  })

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath('/taller')
}
