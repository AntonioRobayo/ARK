'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

const SESSION_ROLES = ['mechanic', 'technical_lead', 'shop_manager', 'owner', 'admin']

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
    .select('id, started_at, ended_at')
    .eq('id', sessionId)
    .eq('tenant_id', profile.tenant_id)
    .is('ended_at', null)
    .single()

  if (!session) return { error: 'Active session not found' }

  const endedAt = new Date()
  const durationMinutes = Math.max(1, Math.floor(
    (endedAt.getTime() - new Date(session.started_at).getTime()) / 60000
  ))

  await adminClient.from('ot_work_session').update({
    ended_at:         endedAt.toISOString(),
    duration_minutes: durationMinutes,
  }).eq('id', sessionId).eq('tenant_id', profile.tenant_id)

  revalidatePath('/taller')
}
