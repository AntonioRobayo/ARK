'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

const SESSION_ROLES = ['mechanic', 'technical_lead', 'shop_manager', 'owner', 'admin']

export async function startPhaseWorkSession(phaseId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) return { error: 'No profile' }
  if (!SESSION_ROLES.includes(profile.role ?? '')) return { error: 'Unauthorized' }

  // Obtener la fase
  const { data: phase } = await adminClient
    .from('work_order_area_phase')
    .select('id, work_order_id, area_id, assigned_to_id, started_at')
    .eq('id', phaseId)
    .eq('tenant_id', profile.tenant_id)
    .single()

  if (!phase) return { error: 'Phase not found' }
  if (!phase.assigned_to_id) return { error: 'No technician assigned' }

  // Mecánico solo puede iniciar su propio timer
  const isMechanic = profile.role === 'mechanic'
  if (isMechanic && phase.assigned_to_id !== user.id) return { error: 'Unauthorized' }

  // Buscar o crear ot_assignment para esta fase
  const { data: existing } = await adminClient
    .from('ot_assignment')
    .select('id, status')
    .eq('tenant_id', profile.tenant_id)
    .eq('work_order_id', phase.work_order_id)
    .eq('area_id', phase.area_id)
    .eq('technician_id', phase.assigned_to_id)
    .neq('status', 'done')
    .maybeSingle()

  let assignmentId = existing?.id

  if (!assignmentId) {
    const { data: created } = await adminClient
      .from('ot_assignment')
      .insert({
        tenant_id:    profile.tenant_id,
        work_order_id: phase.work_order_id,
        area_id:      phase.area_id,
        technician_id: phase.assigned_to_id,
        assigned_by:  user.id,
        status:       'assigned',
      })
      .select('id')
      .single()
    if (!created) return { error: 'Could not create assignment' }
    assignmentId = created.id
  }

  if (existing?.status === 'done') return { error: 'Assignment already done' }

  // Verificar que no haya sesión activa
  const { data: openSession } = await adminClient
    .from('ot_work_session')
    .select('id')
    .eq('ot_assignment_id', assignmentId)
    .eq('tenant_id', profile.tenant_id)
    .is('ended_at', null)
    .maybeSingle()

  if (openSession) return { error: 'Session already active' }

  const now = new Date().toISOString()
  // Si la fase ya fue iniciada, retroceder el inicio de la sesión a ese momento
  const sessionStart = phase.started_at ?? now

  // acted_by_other: quien inicia no es el técnico asignado
  const actedByOther = user.id !== phase.assigned_to_id

  await Promise.all([
    adminClient.from('ot_assignment')
      .update({ status: 'in_progress', started_at: sessionStart })
      .eq('id', assignmentId)
      .eq('tenant_id', profile.tenant_id),
    adminClient.from('ot_work_session').insert({
      tenant_id:        profile.tenant_id,
      ot_assignment_id: assignmentId,
      started_at:       sessionStart,
    }),
    adminClient.from('work_order_event_log').insert({
      tenant_id:     profile.tenant_id,
      work_order_id: phase.work_order_id,
      event_type:    'work_session_started',
      description:   actedByOther
        ? `Sesión iniciada por ${profile.role} en nombre del técnico asignado`
        : 'Técnico inició sesión de trabajo',
      performed_by:  user.id,
      metadata: {
        phase_id:       phase.id,
        area_id:        phase.area_id,
        assignment_id:  assignmentId,
        technician_id:  phase.assigned_to_id,
        acted_by_other: actedByOther,
        session_start:  sessionStart,
        registered_at:  now,
      },
    }),
  ])

  revalidatePath('/taller')
}

export async function startWorkSession(assignmentId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) return { error: 'No profile' }
  if (!SESSION_ROLES.includes(profile.role ?? '')) return { error: 'Unauthorized' }

  // Verificar que el assignment pertenece al tenant
  const { data: assignment } = await adminClient
    .from('ot_assignment')
    .select('id, status, ot_area_route_id')
    .eq('id', assignmentId)
    .eq('tenant_id', profile.tenant_id)
    .single()

  if (!assignment) return { error: 'Assignment not found' }
  if (assignment.status === 'done') return { error: 'Assignment already done' }

  // Verificar que no haya sesión activa abierta para este assignment
  const { data: openSession } = await adminClient
    .from('ot_work_session')
    .select('id')
    .eq('ot_assignment_id', assignmentId)
    .eq('tenant_id', profile.tenant_id)
    .is('ended_at', null)
    .maybeSingle()

  if (openSession) return { error: 'Session already active' }

  const now = new Date().toISOString()

  await Promise.all([
    // Marcar assignment como in_progress si estaba assigned
    assignment.status === 'assigned'
      ? adminClient
          .from('ot_assignment')
          .update({ status: 'in_progress', started_at: now })
          .eq('id', assignmentId)
          .eq('tenant_id', profile.tenant_id)
      : Promise.resolve(),
    adminClient.from('ot_work_session').insert({
      tenant_id:        profile.tenant_id,
      ot_assignment_id: assignmentId,
      started_at:       now,
    }),
  ])

  revalidatePath('/taller')
}

export async function pauseWorkSession(sessionId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) return { error: 'No profile' }
  if (!SESSION_ROLES.includes(profile.role ?? '')) return { error: 'Unauthorized' }

  const { data: session } = await adminClient
    .from('ot_work_session')
    .select('id, ot_assignment_id, started_at, ended_at')
    .eq('id', sessionId)
    .eq('tenant_id', profile.tenant_id)
    .is('ended_at', null)
    .single()

  if (!session) return { error: 'Active session not found' }

  const endedAt = new Date()
  const durationMinutes = Math.max(1, Math.floor(
    (endedAt.getTime() - new Date(session.started_at).getTime()) / 60000
  ))

  // Obtener el work_order_id para el log (a través del assignment)
  const { data: assignment } = await adminClient
    .from('ot_assignment')
    .select('work_order_id, area_id, technician_id')
    .eq('id', session.ot_assignment_id)
    .eq('tenant_id', profile.tenant_id)
    .single()

  const actedByOther = assignment ? user.id !== assignment.technician_id : false

  await Promise.all([
    adminClient.from('ot_work_session').update({
      ended_at:         endedAt.toISOString(),
      duration_minutes: durationMinutes,
    }).eq('id', sessionId).eq('tenant_id', profile.tenant_id),

    assignment
      ? adminClient.from('work_order_event_log').insert({
          tenant_id:     profile.tenant_id,
          work_order_id: assignment.work_order_id,
          event_type:    'work_session_paused',
          description:   actedByOther
            ? `Sesión pausada por ${profile.role} en nombre del técnico`
            : `Sesión pausada — ${durationMinutes} min trabajados`,
          performed_by:  user.id,
          metadata: {
            session_id:     sessionId,
            assignment_id:  session.ot_assignment_id,
            area_id:        assignment.area_id,
            technician_id:  assignment.technician_id,
            duration_minutes: durationMinutes,
            acted_by_other: actedByOther,
            started_at:     session.started_at,
            ended_at:       endedAt.toISOString(),
          },
        })
      : Promise.resolve(),
  ])

  // Si no quedan sesiones abiertas, devolver assignment a 'assigned' (pausado)
  const { count: openCount } = await adminClient
    .from('ot_work_session')
    .select('*', { count: 'exact', head: true })
    .eq('ot_assignment_id', session.ot_assignment_id)
    .eq('tenant_id', profile.tenant_id)
    .is('ended_at', null)

  if ((openCount ?? 0) === 0) {
    await adminClient
      .from('ot_assignment')
      .update({ status: 'assigned' })
      .eq('id', session.ot_assignment_id)
      .eq('tenant_id', profile.tenant_id)
      .eq('status', 'in_progress')
  }

  revalidatePath('/taller')
}
