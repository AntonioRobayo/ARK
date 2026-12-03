'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

const ASSIGNMENT_ROLES = ['owner', 'admin', 'shop_manager', 'technical_lead', 'receptionist']

export async function addAssignment(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const workOrderId   = formData.get('work_order_id') as string
  const technicianId  = formData.get('technician_id') as string
  const areaId          = (formData.get('area_id') as string) || null
  const otAreaRouteId   = (formData.get('ot_area_route_id') as string) || null
  const notes           = (formData.get('notes') as string)?.trim() || null

  const { data: profile } = await adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single()
  if (!profile?.tenant_id) return
  if (!ASSIGNMENT_ROLES.includes(profile.role ?? '')) return

  // Avoid duplicates for active assignments
  const { count } = await adminClient
    .from('ot_assignment')
    .select('*', { count: 'exact', head: true })
    .eq('work_order_id', workOrderId)
    .eq('technician_id', technicianId)
    .neq('status', 'done')

  if ((count ?? 0) > 0) return

  await adminClient.from('ot_assignment').insert({
    tenant_id:          profile.tenant_id,
    work_order_id:      workOrderId,
    technician_id:      technicianId,
    area_id:            areaId,
    ot_area_route_id:   otAreaRouteId,
    notes,
    status:             'assigned',
    assigned_by:        user.id,
  })

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     profile.tenant_id,
    work_order_id: workOrderId,
    event_type:    'technician_assigned',
    description:   'Técnico asignado',
    performed_by:  user.id,
    metadata: { technician_id: technicianId, area_id: areaId },
  })

  revalidatePath(`/work-orders/${workOrderId}`)
}

export async function removeAssignment(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const assignmentId = formData.get('assignment_id') as string
  const workOrderId  = formData.get('work_order_id') as string

  const { data: profile } = await adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single()
  if (!profile?.tenant_id) return
  if (!ASSIGNMENT_ROLES.includes(profile.role ?? '')) return

  await adminClient.from('ot_assignment').delete().eq('id', assignmentId).eq('tenant_id', profile.tenant_id)

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     profile.tenant_id,
    work_order_id: workOrderId,
    event_type:    'technician_removed',
    description:   'Técnico removido de la orden',
    performed_by:  user.id,
    metadata: { assignment_id: assignmentId },
  })

  revalidatePath(`/work-orders/${workOrderId}`)
}

export async function startAssignment(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const assignmentId = formData.get('assignment_id') as string
  const workOrderId  = formData.get('work_order_id') as string

  const { data: profile } = await adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single()
  if (!profile?.tenant_id) return
  if (!ASSIGNMENT_ROLES.includes(profile.role ?? '')) return

  await adminClient.from('ot_assignment').update({
    status:     'in_progress',
    started_at: new Date().toISOString(),
  }).eq('id', assignmentId).eq('tenant_id', profile.tenant_id)

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     profile.tenant_id,
    work_order_id: workOrderId,
    event_type:    'technician_started',
    description:   'Técnico inició trabajo',
    performed_by:  user.id,
    metadata: { assignment_id: assignmentId },
  })

  revalidatePath(`/work-orders/${workOrderId}`)
}

export async function finishAssignment(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const assignmentId = formData.get('assignment_id') as string
  const workOrderId  = formData.get('work_order_id') as string
  const notes        = (formData.get('notes') as string)?.trim() || null

  const { data: profile } = await adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single()
  if (!profile?.tenant_id) return
  if (!ASSIGNMENT_ROLES.includes(profile.role ?? '')) return

  await adminClient.from('ot_assignment').update({
    status:      'done',
    finished_at: new Date().toISOString(),
    notes:       notes,
  }).eq('id', assignmentId).eq('tenant_id', profile.tenant_id)

  await adminClient.from('work_order_event_log').insert({
    tenant_id:     profile.tenant_id,
    work_order_id: workOrderId,
    event_type:    'technician_finished',
    description:   'Técnico finalizó trabajo',
    performed_by:  user.id,
    metadata: { assignment_id: assignmentId, notes },
  })

  revalidatePath(`/work-orders/${workOrderId}`)
}
