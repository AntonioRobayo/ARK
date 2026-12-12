import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { TallerBoardClient } from './TallerBoardClient'

export default async function TallerPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) redirect('/dashboard')

  const BOARD_ROLES = ['owner', 'admin', 'shop_manager', 'technical_lead', 'receptionist', 'mechanic']
  if (!BOARD_ROLES.includes(profile.role ?? '')) redirect('/dashboard')

  const tenantId = profile.tenant_id

  const [
    { data: areas },
    { data: rawPhases },
    { data: techs },
    { data: pendingPartReqs },
  ] = await Promise.all([
    adminClient
      .from('workshop_area')
      .select('id, name, color, sort_order')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('sort_order'),
    adminClient
      .from('work_order_area_phase')
      .select(`
        id, area_id, phase_order, status, started_at, assigned_to_id,
        assigned_to:assigned_to_id(id, first_name, last_name),
        work_order:work_order_id(
          id, number, status,
          vehicle:vehicle_id(plate, brand, model),
          customer:customer_id(first_name, last_name)
        )
      `)
      .eq('tenant_id', tenantId)
      .in('status', ['in_progress', 'blocked']),
    adminClient
      .from('user_profile')
      .select('id, first_name, last_name, role')
      .eq('tenant_id', tenantId)
      .in('role', ['mechanic', 'shop_manager', 'owner', 'admin'])
      .order('first_name'),
    adminClient
      .from('ot_part_request')
      .select('work_order_id')
      .eq('tenant_id', tenantId)
      .eq('status', 'pending'),
  ])

  // Buscar assignments de ot_assignment para las fases con técnico asignado
  const phaseWorkOrderIds = (rawPhases ?? [])
    .filter((p: any) => p.assigned_to_id)
    .map((p: any) => {
      const wo = Array.isArray(p.work_order) ? p.work_order[0] : p.work_order
      return wo?.id as string | undefined
    })
    .filter(Boolean) as string[]

  // phaseId → { assignmentId, openSession, totalMinutes }
  const phaseSessionMap: Record<string, { assignmentId: string | null; openSession: any; totalMinutes: number }> = {}

  if (phaseWorkOrderIds.length > 0) {
    const { data: phaseAssignments } = await adminClient
      .from('ot_assignment')
      .select('id, status, work_order_id, area_id, technician_id')
      .eq('tenant_id', tenantId)
      .in('work_order_id', phaseWorkOrderIds)
      .neq('status', 'done')

    // Indexar por clave compuesta
    const assignmentByKey: Record<string, string> = {}
    for (const a of phaseAssignments ?? []) {
      const key = `${a.work_order_id}:${a.area_id}:${a.technician_id}`
      assignmentByKey[key] = a.id
    }

    for (const p of rawPhases ?? []) {
      if (!p.assigned_to_id) continue
      const wo = Array.isArray(p.work_order) ? p.work_order[0] : p.work_order
      const key = `${wo?.id}:${p.area_id}:${p.assigned_to_id}`
      phaseSessionMap[p.id] = { assignmentId: assignmentByKey[key] ?? null, openSession: null, totalMinutes: 0 }
    }

    const matchedIds = Object.values(assignmentByKey)
    if (matchedIds.length > 0) {
      const [{ data: openSessions }, { data: closedSessions }] = await Promise.all([
        adminClient.from('ot_work_session')
          .select('id, ot_assignment_id, started_at, ended_at, duration_minutes')
          .in('ot_assignment_id', matchedIds)
          .eq('tenant_id', tenantId)
          .is('ended_at', null),
        adminClient.from('ot_work_session')
          .select('ot_assignment_id, duration_minutes')
          .in('ot_assignment_id', matchedIds)
          .eq('tenant_id', tenantId)
          .not('ended_at', 'is', null),
      ])

      const openByAssignment: Record<string, any> = {}
      for (const s of openSessions ?? []) openByAssignment[s.ot_assignment_id] = s

      const totalByAssignment: Record<string, number> = {}
      for (const s of closedSessions ?? []) {
        totalByAssignment[s.ot_assignment_id] = (totalByAssignment[s.ot_assignment_id] ?? 0) + (s.duration_minutes ?? 0)
      }

      for (const phaseId of Object.keys(phaseSessionMap)) {
        const { assignmentId } = phaseSessionMap[phaseId]
        if (assignmentId) {
          phaseSessionMap[phaseId].openSession = openByAssignment[assignmentId] ?? null
          phaseSessionMap[phaseId].totalMinutes = totalByAssignment[assignmentId] ?? 0
        }
      }
    }
  }

  // Normalizar work_order_area_phase al shape que espera TallerBoardClient
  const activeRoutes = (rawPhases ?? []).map((p: any) => {
    const wo = Array.isArray(p.work_order) ? p.work_order[0] ?? null : p.work_order
    const sess = phaseSessionMap[p.id]
    return {
      id: p.id,
      area_id: p.area_id,
      order: p.phase_order,
      status: p.status === 'in_progress' ? 'active' : p.status,
      started_at: p.started_at,
      notes: null,
      work_order: wo,
      _assigned_to_id: p.assigned_to_id,
      _assigned_to: Array.isArray(p.assigned_to) ? p.assigned_to[0] ?? null : p.assigned_to,
      _assignment_id: sess?.assignmentId ?? null,
      _open_session: sess?.openSession ?? null,
      _total_minutes: sess?.totalMinutes ?? 0,
    }
  })

  // OTs con fase activa => excluirlas de "Por iniciar"
  const activeWorkOrderIds = new Set(
    activeRoutes.map(r => r.work_order?.id).filter(Boolean) as string[]
  )

  const { data: pendingStartOTs } = await adminClient
    .from('work_order')
    .select(`
      id, number, priority,
      vehicle:vehicle_id(plate, brand, model),
      customer:customer_id(first_name, last_name)
    `)
    .eq('tenant_id', tenantId)
    .eq('status', 'authorized')
    .order('created_at', { ascending: true })

  // Construir assignments sintéticos desde assigned_to_id de la fase
  // (work_order_area_phase no usa ot_assignment — el técnico queda en la fase directamente)
  const assignments = (rawPhases ?? [])
    .filter((p: any) => p.assigned_to_id)
    .map((p: any) => {
      const assignedTo = Array.isArray(p.assigned_to) ? p.assigned_to[0] ?? null : p.assigned_to
      return {
        id: `phase-${p.id}`,    // id sintético para el componente
        status: 'assigned',
        ot_area_route_id: p.id, // apunta al id de la fase (coincide con activeRoutes[].id)
        technician: assignedTo,
        active_session: null,   // work sessions en desarrollo
        total_minutes: 0,
      }
    })

  const canEdit = ['owner', 'admin', 'shop_manager', 'technical_lead'].includes(profile.role ?? '')

  const otIdsWithPendingParts = new Set((pendingPartReqs ?? []).map((r: any) => r.work_order_id as string))

  return (
    <div className="max-w-full">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Tablero del taller</h1>
          <p className="text-sm text-gray-400 mt-0.5">Vehículos activos por área</p>
        </div>
        <Link
          href="/work-orders"
          className="text-sm text-gray-500 hover:text-gray-900 transition-colors"
        >
          ← Órdenes de trabajo
        </Link>
      </div>

      {(areas ?? []).length === 0 ? (
        <div className="text-center py-16">
          <p className="text-gray-400 text-sm">No hay áreas configuradas.</p>
          <Link href="/settings/areas" className="text-sm text-slate-600 hover:underline mt-2 inline-block">
            Configurar áreas →
          </Link>
        </div>
      ) : (
        <TallerBoardClient
          areas={areas ?? []}
          activeRoutes={(activeRoutes ?? []).map((r: any) => ({
            ...r,
            work_order: Array.isArray(r.work_order) ? r.work_order[0] ?? null : r.work_order,
          }))}
          assignments={assignments}
          availableTechnicians={techs ?? []}
          canEdit={canEdit}
          currentUserId={user.id}
          currentUserRole={profile.role ?? ''}
          otIdsWithPendingParts={otIdsWithPendingParts}
          pendingStartOTs={(pendingStartOTs ?? [])
            .filter((ot: any) => !activeWorkOrderIds.has(ot.id))
            .map((ot: any) => ({
              ...ot,
              vehicle: Array.isArray(ot.vehicle) ? ot.vehicle[0] ?? null : ot.vehicle,
              customer: Array.isArray(ot.customer) ? ot.customer[0] ?? null : ot.customer,
            }))}
        />
      )}
    </div>
  )
}
