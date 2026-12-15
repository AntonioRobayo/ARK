'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

async function getActorContext() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')
  const admin = createAdminClient()
  const { data: profile } = await admin.from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) redirect('/auth/login')
  return { user, admin, tenantId: profile.tenant_id }
}

export async function addAreaPhase(formData: FormData) {
  const { user, admin, tenantId } = await getActorContext()
  const workOrderId = formData.get('work_order_id') as string
  const areaId = formData.get('area_id') as string
  if (!workOrderId || !areaId) return

  // next phase_order = max + 1
  const { data: existing } = await admin
    .from('work_order_area_phase')
    .select('phase_order')
    .eq('work_order_id', workOrderId)
    .order('phase_order', { ascending: false })
    .limit(1)

  const nextOrder = (existing?.[0]?.phase_order ?? -1) + 1

  await admin.from('work_order_area_phase').insert({
    tenant_id: tenantId,
    work_order_id: workOrderId,
    area_id: areaId,
    phase_order: nextOrder,
    status: 'pending',
    created_by: user.id,
  })

  revalidatePath(`/work-orders/${workOrderId}`)
}

export async function removeAreaPhase(formData: FormData) {
  const { admin } = await getActorContext()
  const phaseId = formData.get('phase_id') as string
  const workOrderId = formData.get('work_order_id') as string
  if (!phaseId || !workOrderId) return

  await admin.from('work_order_area_phase').delete().eq('id', phaseId)

  revalidatePath(`/work-orders/${workOrderId}`)
}

export async function assignTechnicianToPhase(formData: FormData) {
  const { user, admin, tenantId } = await getActorContext()
  const phaseId = formData.get('phase_id') as string
  const workOrderId = formData.get('work_order_id') as string
  const technicianId = (formData.get('technician_id') as string) || null

  if (!phaseId || !workOrderId) return

  await Promise.all([
    admin.from('work_order_area_phase').update({
      assigned_to_id: technicianId,
      assigned_by_id: technicianId ? user.id : null,
      assigned_at: technicianId ? new Date().toISOString() : null,
    }).eq('id', phaseId),
    admin.from('work_order_event_log').insert({
      tenant_id: tenantId,
      work_order_id: workOrderId,
      event_type: technicianId ? 'phase_technician_assigned' : 'phase_technician_removed',
      description: technicianId ? 'Técnico asignado a fase' : 'Técnico removido de fase',
      performed_by: user.id,
      metadata: { phase_id: phaseId, technician_id: technicianId },
    }),
  ])

  revalidatePath(`/work-orders/${workOrderId}`)
}

export async function updatePhaseStatus(formData: FormData) {
  const { user, admin, tenantId } = await getActorContext()
  const phaseId      = formData.get('phase_id') as string
  const workOrderId  = formData.get('work_order_id') as string
  const status       = formData.get('status') as string
  const assignedToId = (formData.get('assigned_to_id') as string) || null
  const otNumber     = (formData.get('ot_number') as string) || null
  const areaName     = (formData.get('area_name') as string) || null
  if (!phaseId || !workOrderId || !status) return

  const now = new Date().toISOString()
  const updates: Record<string, string> = { status }
  if (status === 'in_progress') updates.started_at = now
  if (status === 'completed' || status === 'skipped') updates.completed_at = now

  const EVENT: Record<string, { type: string; desc: string }> = {
    in_progress: { type: 'phase_started',   desc: 'Fase iniciada' },
    completed:   { type: 'phase_completed', desc: 'Fase completada' },
    skipped:     { type: 'phase_skipped',   desc: 'Fase omitida' },
  }

  // Detectar si quien actuó es distinto al técnico asignado
  const actedByDifferentUser = assignedToId && assignedToId !== user.id

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ops: PromiseLike<any>[] = [
    admin.from('work_order_area_phase').update(updates).eq('id', phaseId).then(),
    EVENT[status]
      ? admin.from('work_order_event_log').insert({
          tenant_id:    tenantId,
          work_order_id: workOrderId,
          event_type:   EVENT[status].type,
          description:  EVENT[status].desc,
          performed_by: user.id,
          metadata: {
            phase_id:         phaseId,
            status,
            timestamp:        now,
            ot_number:        otNumber,
            area_name:        areaName,
            assigned_to_id:   assignedToId,
            acted_by_other:   actedByDifferentUser ?? false,
          },
        }).then()
      : Promise.resolve(),
  ]

  // Si la fase se inicia y tiene técnico asignado, auto-crear assignment + sesión
  // para que el tablero muestre el cronómetro desde el primer momento
  if (status === 'in_progress' && assignedToId) {
    // Buscar assignment existente (evitar duplicados)
    const { data: existingAssignment } = await admin
      .from('ot_assignment')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('work_order_id', workOrderId)
      .eq('area_id', formData.get('area_id') as string || '')
      .eq('technician_id', assignedToId)
      .neq('status', 'done')
      .maybeSingle()

    if (!existingAssignment) {
      const areaId = formData.get('area_id') as string
      if (areaId) {
        const { data: newAssignment } = await admin
          .from('ot_assignment')
          .insert({
            tenant_id:     tenantId,
            work_order_id: workOrderId,
            area_id:       areaId,
            technician_id: assignedToId,
            assigned_by:   user.id,
            status:        'in_progress',
            started_at:    now,
          })
          .select('id')
          .single()

        if (newAssignment) {
          ops.push(
            admin.from('ot_work_session').insert({
              tenant_id:        tenantId,
              ot_assignment_id: newAssignment.id,
              started_at:       now,
            }).then()
          )
          ops.push(
            admin.from('work_order_event_log').insert({
              tenant_id:     tenantId,
              work_order_id: workOrderId,
              event_type:    'work_session_started',
              description:   actedByDifferentUser
                ? `Sesión iniciada por ${user.id !== assignedToId ? 'supervisor' : 'técnico'} en nombre del técnico asignado`
                : 'Técnico inició sesión de trabajo',
              performed_by:  user.id,
              metadata: {
                phase_id:       phaseId,
                area_id:        areaId,
                assignment_id:  newAssignment.id,
                technician_id:  assignedToId,
                acted_by_other: actedByDifferentUser ?? false,
                session_start:  now,
              },
            }).then()
          )
        }
      }
    }
  }

  await Promise.all(ops.map(p => Promise.resolve(p)))

  // Al completar/omitir: cerrar sesión activa + marcar assignment como done + auto-avanzar
  if (status === 'completed' || status === 'skipped') {
    const { data: currentPhase } = await admin
      .from('work_order_area_phase')
      .select('phase_order, area_id, assigned_to_id')
      .eq('id', phaseId)
      .single()

    // Cerrar sesión de trabajo activa
    if (currentPhase?.assigned_to_id) {
      const { data: assignment } = await admin
        .from('ot_assignment')
        .select('id')
        .eq('work_order_id', workOrderId)
        .eq('area_id', currentPhase.area_id)
        .eq('technician_id', currentPhase.assigned_to_id)
        .neq('status', 'done')
        .maybeSingle()

      if (assignment) {
        const { data: openSession } = await admin
          .from('ot_work_session')
          .select('id, started_at')
          .eq('ot_assignment_id', assignment.id)
          .is('ended_at', null)
          .maybeSingle()

        if (openSession) {
          const durationMinutes = Math.round(
            (new Date(now).getTime() - new Date(openSession.started_at).getTime()) / 60000
          )
          await Promise.all([
            admin.from('ot_work_session').update({
              ended_at: now,
              duration_minutes: durationMinutes,
            }).eq('id', openSession.id),
            admin.from('ot_assignment').update({
              status: 'done',
              completed_at: now,
            }).eq('id', assignment.id),
          ])
        }
      }
    }

    if (currentPhase) {
      const { data: nextPhase } = await admin
        .from('work_order_area_phase')
        .select('id, area_id, assigned_to_id')
        .eq('work_order_id', workOrderId)
        .eq('status', 'pending')
        .gt('phase_order', currentPhase.phase_order)
        .order('phase_order', { ascending: true })
        .limit(1)
        .maybeSingle()

      if (nextPhase) {
        // Verificar si la siguiente área es Diagnóstico (sistema) para actualizar estado de OT
        const { data: nextArea } = await admin
          .from('workshop_area')
          .select('name, is_system')
          .eq('id', nextPhase.area_id)
          .single()

        await admin.from('work_order_area_phase').update({
          status: 'in_progress',
          started_at: now,
        }).eq('id', nextPhase.id)

        if (nextArea?.is_system && nextArea.name.toLowerCase().includes('diagno')) {
          await admin.from('work_order').update({ status: 'in_diagnosis' }).eq('id', workOrderId)
        }

        if (nextPhase.assigned_to_id) {
          const { data: nextAssignment } = await admin
            .from('ot_assignment')
            .insert({
              tenant_id:     tenantId,
              work_order_id: workOrderId,
              area_id:       nextPhase.area_id,
              technician_id: nextPhase.assigned_to_id,
              assigned_by:   user.id,
              status:        'in_progress',
              started_at:    now,
            })
            .select('id')
            .single()

          if (nextAssignment) {
            await Promise.all([
              admin.from('ot_work_session').insert({
                tenant_id:        tenantId,
                ot_assignment_id: nextAssignment.id,
                started_at:       now,
              }),
              admin.from('work_order_event_log').insert({
                tenant_id:     tenantId,
                work_order_id: workOrderId,
                event_type:    'work_session_started',
                description:   'Sesión iniciada automáticamente al avanzar a siguiente fase',
                performed_by:  user.id,
                metadata: {
                  phase_id:      nextPhase.id,
                  area_id:       nextPhase.area_id,
                  assignment_id: nextAssignment.id,
                  technician_id: nextPhase.assigned_to_id,
                  acted_by_other: true,
                  session_start:  now,
                  auto_advanced:  true,
                },
              }),
            ])
          }
        }
      }
    }
  }

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath('/taller')
}
