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
    { data: activeRoutes },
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
      .from('ot_area_route')
      .select(`
        id, area_id, order, status, started_at, notes,
        work_order:work_order_id(
          id, number, status,
          vehicle:vehicle_id(plate, brand, model),
          customer:customer_id(first_name, last_name)
        )
      `)
      .eq('tenant_id', tenantId)
      .in('status', ['active', 'blocked']),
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

  // OTs autorizadas sin ruta activa => columna "Por iniciar"
  const activeWorkOrderIds = new Set(
    (activeRoutes ?? [])
      .map((r: any) => {
        const wo = Array.isArray(r.work_order) ? r.work_order[0] : r.work_order
        return wo?.id as string | undefined
      })
      .filter(Boolean)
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

  const activeRouteIds = (activeRoutes ?? []).map(r => r.id)

  const { data: rawAssignments } = activeRouteIds.length > 0
    ? await adminClient
        .from('ot_assignment')
        .select('id, status, ot_area_route_id, technician:technician_id(id, first_name, last_name)')
        .in('ot_area_route_id', activeRouteIds)
        .neq('status', 'done')
    : { data: [] }

  const assignmentIds = (rawAssignments ?? []).map((a: any) => a.id)

  // Sesiones activas (ended_at IS NULL) y totales acumulados
  const [{ data: openSessions }, { data: closedSessions }] = assignmentIds.length > 0
    ? await Promise.all([
        adminClient
          .from('ot_work_session')
          .select('id, ot_assignment_id, started_at, ended_at, duration_minutes')
          .in('ot_assignment_id', assignmentIds)
          .eq('tenant_id', tenantId)
          .is('ended_at', null),
        adminClient
          .from('ot_work_session')
          .select('ot_assignment_id, duration_minutes')
          .in('ot_assignment_id', assignmentIds)
          .eq('tenant_id', tenantId)
          .not('ended_at', 'is', null),
      ])
    : [{ data: [] }, { data: [] }]

  // Calcular total_minutes acumulado por assignment (sólo sesiones cerradas)
  const totalByAssignment: Record<string, number> = {}
  for (const s of closedSessions ?? []) {
    totalByAssignment[s.ot_assignment_id] = (totalByAssignment[s.ot_assignment_id] ?? 0) + (s.duration_minutes ?? 0)
  }

  // Indexar sesiones abiertas por assignment
  const openByAssignment: Record<string, any> = {}
  for (const s of openSessions ?? []) {
    openByAssignment[s.ot_assignment_id] = s
  }

  const assignments = (rawAssignments ?? []).map((a: any) => ({
    id: a.id,
    status: a.status,
    ot_area_route_id: a.ot_area_route_id,
    technician: Array.isArray(a.technician) ? a.technician[0] ?? null : a.technician,
    active_session: openByAssignment[a.id] ?? null,
    total_minutes: totalByAssignment[a.id] ?? 0,
  }))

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
