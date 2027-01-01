import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { STATUS_COLOR, STATUS_LABEL } from '@/lib/work-order-utils'
import type { WorkOrderStatus } from '@/types/database'
import { LocalDateOnly } from '@/components/local-date'
import { AdBanner } from '@/components/ad-banner'
import { DashboardFilters } from '@/components/dashboard/DashboardFilters'
import { FinanceSummary, type FinanceRow } from '@/components/dashboard/FinanceSummary'
import { formatRangeLabel, isValidTimeZone, resolveRange, RANGE_LABELS } from '@/lib/dashboard-range'

type SearchParams = Promise<{ sede?: string; rango?: string; desde?: string; hasta?: string }>

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: myProfile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role, branch_id')
    .eq('id', user.id)
    .single()
  if (!myProfile?.tenant_id) redirect('/superadmin')

  const tenantId = myProfile.tenant_id
  const role     = myProfile.role ?? 'mechanic'

  // ── Sedes y zona horaria del taller ─────────────────────────────────────
  const [{ data: tenantRow }, { data: branchRows }] = await Promise.all([
    adminClient.from('tenants').select('timezone').eq('id', tenantId).single(),
    adminClient.from('branch').select('id, name, is_main').eq('tenant_id', tenantId).eq('is_active', true).is('deleted_at', null).order('is_main', { ascending: false }).order('name'),
  ])
  const branches = (branchRows ?? []) as { id: string; name: string }[]
  const tz = isValidTimeZone(tenantRow?.timezone) ? tenantRow!.timezone as string : 'America/Bogota'
  const isMultiBranch = branches.length > 1
  const canPickBranch = ['owner', 'admin'].includes(role) || !myProfile.branch_id
  const lockedBranchId = isMultiBranch && !canPickBranch && branches.some(b => b.id === myProfile.branch_id)
    ? (myProfile.branch_id as string) : null
  const requestedBranch = sp.sede && branches.some(b => b.id === sp.sede) ? sp.sede : null
  const branchFilter: string | null = isMultiBranch ? (lockedBranchId ?? requestedBranch) : null
  const branchName = (id: string | null) => branches.find(b => b.id === id)?.name ?? 'Sin sede'
  const range = resolveRange(sp, tz)

  // ── Role flags ──────────────────────────────────────────────────────────
  const isManager      = ['owner', 'admin', 'shop_manager'].includes(role)
  const isTechLead     = role === 'technical_lead'
  const isOperational  = isManager || isTechLead
  const isReceptionist = role === 'receptionist'
  const isMechanic     = role === 'mechanic'
  const isBodega       = ['parts_manager', 'bodega'].includes(role)
  const showFinancial  = ['owner', 'admin'].includes(role)

  const now        = new Date()
  const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0)
  const todayEnd   = new Date(now); todayEnd.setHours(23, 59, 59, 999)

  // ── Queries (filtradas por sede cuando aplica) ───────────────────────────
  let otQuery = adminClient
    .from('work_order')
    .select('id, number, status, priority, created_at, estimated_delivery_at, customer:customer_id(first_name, last_name), vehicle:vehicle_id(plate, brand, model)')
    .eq('tenant_id', tenantId)
    .not('status', 'in', '("closed","cancelled","delivered_with_balance")')
    .order('estimated_delivery_at', { ascending: true, nullsFirst: false })
  if (branchFilter) otQuery = otQuery.eq('branch_id', branchFilter)

  let partsQuery = adminClient
    .from('ot_part_request')
    .select(branchFilter ? 'id, work_order!inner(branch_id)' : 'id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'pending')
  if (branchFilter) partsQuery = partsQuery.eq('work_order.branch_id', branchFilter)

  let pendingInvQuery = adminClient
    .from('invoice')
    .select(branchFilter ? 'id, number, total, paid_amount, work_order!inner(branch_id)' : 'id, number, total, paid_amount', { count: 'exact' })
    .eq('tenant_id', tenantId)
    .in('status', ['issued', 'partially_paid'])
    .order('created_at', { ascending: false })
    .limit(5)
  if (branchFilter) pendingInvQuery = pendingInvQuery.eq('work_order.branch_id', branchFilter)

  const [
    { data: rawOTs },
    { count: pendingPartsCount },
    { data: financeRows },
    { data: pendingInvoices, count: pendingInvoiceCount },
    { data: myAssignments },
    { data: myAreaPhases },
  ] = await Promise.all([
    otQuery,
    partsQuery,
    showFinancial
      ? adminClient.rpc('dashboard_finance_by_branch', {
          p_tenant: tenantId,
          p_from: range.from.toISOString(),
          p_to: range.to.toISOString(),
          p_branch: branchFilter,
        })
      : Promise.resolve({ data: [] as any[] }),
    showFinancial
      ? pendingInvQuery
      : Promise.resolve({ data: [] as any[], count: 0 }),
    // mechanic: sus asignaciones activas (tabla legacy)
    isMechanic
      ? adminClient.from('ot_assignment').select('work_order_id').eq('tenant_id', tenantId).eq('technician_id', user.id).neq('status', 'done').not('work_order_id', 'is', null)
      : Promise.resolve({ data: [] }),
    // fases de área asignadas al usuario actual
    adminClient
      .from('work_order_area_phase')
      .select(`
        id, phase_order, status,
        work_order:work_order_id(id, number, vehicle:vehicle_id(plate, brand, model)),
        area:area_id(name, color)
      `)
      .eq('assigned_to_id', user.id)
      .in('status', ['pending', 'in_progress'])
      .order('status', { ascending: false })
      .order('phase_order', { ascending: true }),
  ])

  // ── Normalize OTs ────────────────────────────────────────────────────────
  const myAssignedIds = new Set(
    (myAssignments ?? []).map((a: any) => a.work_order_id).filter(Boolean)
  )

  const allOTs = (rawOTs ?? []).map((ot: any) => ({
    ...ot,
    customer:     Array.isArray(ot.customer) ? ot.customer[0] : ot.customer,
    vehicle:      Array.isArray(ot.vehicle)  ? ot.vehicle[0]  : ot.vehicle,
    deliveryDate: ot.estimated_delivery_at ? new Date(ot.estimated_delivery_at) : null,
  }))

  // Mecánico solo ve sus OTs; los demás ven todas
  const ots = isMechanic ? allOTs.filter(o => myAssignedIds.has(o.id)) : allOTs

  // ── Clasificaciones ──────────────────────────────────────────────────────
  const overdueOTs   = ots.filter(o => o.deliveryDate && o.deliveryDate < todayStart)
  const todayOTs     = ots.filter(o => o.deliveryDate && o.deliveryDate >= todayStart && o.deliveryDate <= todayEnd)
  const upcomingOTs  = ots.filter(o => o.deliveryDate && o.deliveryDate > todayEnd)
  const readyOTs     = ots.filter(o => ['ready_for_delivery', 'quality_control'].includes(o.status))
  const blockedOTs   = ots.filter(o => (o.status as string).startsWith('blocked'))
  const blockedParts = ots.filter(o => o.status === 'blocked_parts')
  const blockedClient = ots.filter(o => ['blocked_customer', 'awaiting_authorization', 'quotation_sent'].includes(o.status))
  const inExecOTs    = ots.filter(o => o.status === 'in_execution')
  const diagOTs      = ots.filter(o => ['in_diagnosis', 'received'].includes(o.status))
  const pendingOTs   = ots.filter(o => ['authorized', 'quotation_sent', 'awaiting_authorization'].includes(o.status))

  // ── Totales financieros (owner/admin) ────────────────────────────────────
  const finance = ((financeRows ?? []) as any[]).map(r => ({
    branchId:   (r.branch_id ?? null) as string | null,
    collected:  Number(r.collected ?? 0),
    invoiced:   Number(r.invoiced ?? 0),
    receivable: Number(r.receivable ?? 0),
  }))
  const financeTotal = finance.reduce(
    (t, r) => ({ collected: t.collected + r.collected, invoiced: t.invoiced + r.invoiced, receivable: t.receivable + r.receivable }),
    { collected: 0, invoiced: 0, receivable: 0 },
  )
  const financeBreakdown: FinanceRow[] | null = isMultiBranch && !branchFilter
    ? [
        ...branches.map(b => {
          const r = finance.find(f => f.branchId === b.id)
          return { branchId: b.id, name: b.name, collected: r?.collected ?? 0, invoiced: r?.invoiced ?? 0, receivable: r?.receivable ?? 0 }
        }),
        ...finance.filter(f => f.branchId === null || !branches.some(b => b.id === f.branchId))
          .map(f => ({ ...f, name: 'Sin sede' })),
      ]
    : null
  const rangeLabel = `${RANGE_LABELS[range.key]} (${formatRangeLabel(range)})`
  const scopeLabel = branchFilter ? branchName(branchFilter) : isMultiBranch ? 'Todas las sedes' : (branches[0]?.name ?? 'Taller')

  function daysOverdue(date: Date) {
    return Math.floor((todayStart.getTime() - date.getTime()) / 86400000)
  }

  // ── Vehículos en taller (días de permanencia) — solo gerentes ───────────
  const vehiclesInShop = isManager
    ? [...allOTs]
        .map(ot => ({
          ...ot,
          daysInShop: Math.floor((now.getTime() - new Date(ot.created_at).getTime()) / 86400000),
        }))
        .sort((a, b) => b.daysInShop - a.daysInShop)
        .slice(0, 10)
    : []

  // ── Alert conditions por rol ─────────────────────────────────────────────
  const alertVencidas  = overdueOTs.length > 0
  const alertBloqueadas = blockedOTs.length > 0
  const alertRepuestos  = (pendingPartsCount ?? 0) > 0
  const alertCliente    = blockedClient.length > 0

  const showAlerts =
    (isManager || isTechLead)   && (alertVencidas || alertBloqueadas || alertRepuestos) ||
    isReceptionist               && (alertVencidas || alertCliente) ||
    isBodega                     && alertRepuestos ||
    isMechanic                   && overdueOTs.length > 0

  // ── Helpers ──────────────────────────────────────────────────────────────
  function OTRow({ ot, accent }: { ot: typeof ots[0]; accent: string }) {
    return (
      <Link href={`/work-orders/${ot.id}`}
        className="flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors">
        <div className="flex items-center gap-3 min-w-0">
          <span className={`w-1.5 h-8 rounded-full shrink-0 ${accent}`} />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-bold text-gray-800">{ot.number}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                {STATUS_LABEL[ot.status as WorkOrderStatus]}
              </span>
              {ot.deliveryDate && ot.deliveryDate < todayStart && (
                <span className="text-xs font-bold text-red-600 bg-red-100 px-2 py-0.5 rounded-full">
                  {daysOverdue(ot.deliveryDate)}d de retraso
                </span>
              )}
              {ot.deliveryDate && ot.deliveryDate >= todayStart && ot.deliveryDate <= todayEnd && (
                <span className="text-xs font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">Hoy</span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-0.5 truncate">
              {ot.vehicle?.plate}{ot.vehicle?.brand ? ` · ${ot.vehicle.brand}` : ''}{ot.vehicle?.model ? ` ${ot.vehicle.model}` : ''}
              {ot.customer ? ` — ${ot.customer.first_name} ${ot.customer.last_name}` : ''}
            </p>
          </div>
        </div>
        {ot.estimated_delivery_at && (
          <p className="text-xs text-gray-400 font-medium shrink-0 ml-3">
            <LocalDateOnly date={ot.estimated_delivery_at} options={{ day: '2-digit', month: 'short' }} />
          </p>
        )}
      </Link>
    )
  }

  return (
    <div className="space-y-5 max-w-full">
      <AdBanner placementSlug="dashboard_banner" />

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-sm text-gray-400 mt-0.5">
            <LocalDateOnly date={now} options={{ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }} />
          </p>
        </div>
        {(isManager || isTechLead || isReceptionist) && (
          <Link href="/work-orders/new"
            className="bg-[#FF7316] hover:bg-[#EA580C] text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
            + Nueva OT
          </Link>
        )}
      </div>

      {/* ── FILTROS (sede / rango) ── */}
      <DashboardFilters
        branches={branches}
        selectedBranch={branchFilter}
        canPickBranch={canPickBranch}
        lockedBranchName={lockedBranchId ? branchName(lockedBranchId) : null}
        showRange={showFinancial}
        rangeKey={range.key}
        fromDate={range.fromDate}
        toDate={range.toDate}
      />

      {/* ── ALERTAS ── */}
      {showAlerts && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex flex-wrap gap-4 items-center">
          <span className="text-red-600 font-bold text-sm uppercase tracking-wide shrink-0">⚠ Alertas</span>

          {alertVencidas && (isManager || isTechLead || isReceptionist || isMechanic) && (
            <span className="text-sm text-red-700 font-medium">
              🕐 {overdueOTs.length} entrega{overdueOTs.length !== 1 ? 's' : ''} vencida{overdueOTs.length !== 1 ? 's' : ''}
            </span>
          )}
          {alertBloqueadas && (isManager || isTechLead) && (
            <Link href="/work-orders" className="text-sm text-red-700 font-medium hover:underline">
              🔴 {blockedOTs.length} OT{blockedOTs.length !== 1 ? 's' : ''} bloqueada{blockedOTs.length !== 1 ? 's' : ''}
            </Link>
          )}
          {alertRepuestos && (isManager || isTechLead || isBodega) && (
            <Link href="/bodega" className="text-sm text-red-700 font-medium hover:underline">
              📦 {pendingPartsCount} repuesto{(pendingPartsCount ?? 0) !== 1 ? 's' : ''} pendiente{(pendingPartsCount ?? 0) !== 1 ? 's' : ''} en bodega
            </Link>
          )}
          {alertCliente && isReceptionist && (
            <span className="text-sm text-red-700 font-medium">
              📞 {blockedClient.length} cliente{blockedClient.length !== 1 ? 's' : ''} esperando respuesta
            </span>
          )}
        </div>
      )}

      {/* ── RESUMEN FINANCIERO (owner/admin) ── */}
      {showFinancial && (
        <FinanceSummary
          rangeLabel={rangeLabel}
          scopeLabel={scopeLabel}
          total={financeTotal}
          pendingInvoiceCount={pendingInvoiceCount ?? 0}
          breakdown={financeBreakdown}
        />
      )}

      {/* ── BODEGA: vista enfocada en repuestos ── */}
      {isBodega && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className={`rounded-xl p-5 border ${(pendingPartsCount ?? 0) > 0 ? 'bg-orange-50 border-orange-200' : 'bg-white border-gray-200'}`}>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Repuestos pendientes</p>
            <p className={`text-5xl font-bold mt-1 ${(pendingPartsCount ?? 0) > 0 ? 'text-[#FF7316]' : 'text-gray-200'}`}>
              {pendingPartsCount ?? 0}
            </p>
            <Link href="/bodega" className="mt-3 inline-block text-sm font-medium text-[#FF7316] hover:underline">
              Ir al despacho →
            </Link>
          </div>
          <div className={`rounded-xl p-5 border ${blockedParts.length > 0 ? 'bg-red-50 border-red-200' : 'bg-white border-gray-200'}`}>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">OTs bloqueadas por repuestos</p>
            {blockedParts.length === 0 ? (
              <p className="text-sm text-gray-300">Sin bloqueos ✓</p>
            ) : (
              <div className="space-y-1.5">
                {blockedParts.map(ot => (
                  <Link key={ot.id} href={`/work-orders/${ot.id}`}
                    className="block text-sm font-mono font-bold text-red-700 hover:underline">
                    {ot.number}
                    <span className="font-normal text-xs text-gray-500 ml-2">
                      {ot.vehicle?.plate}{ot.customer ? ` · ${ot.customer.first_name}` : ''}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── MIS FASES ASIGNADAS (cualquier rol con fases en work_order_area_phase) ── */}
      {(myAreaPhases ?? []).length > 0 && (
        <div className="bg-white border border-blue-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-blue-100 bg-blue-50 flex items-center justify-between">
            <div>
              <p className="font-semibold text-blue-800 text-sm">🔧 Mis fases asignadas</p>
              <p className="text-xs text-blue-500 mt-0.5">{(myAreaPhases ?? []).length} fase{(myAreaPhases ?? []).length !== 1 ? 's' : ''} pendiente{(myAreaPhases ?? []).length !== 1 ? 's' : ''}</p>
            </div>
          </div>
          <div className="divide-y divide-gray-50">
            {(myAreaPhases ?? []).map((phase: any) => {
              const wo = Array.isArray(phase.work_order) ? phase.work_order[0] : phase.work_order
              const area = Array.isArray(phase.area) ? phase.area[0] : phase.area
              const vehicle = Array.isArray(wo?.vehicle) ? wo?.vehicle[0] : wo?.vehicle
              return (
                <Link key={phase.id} href={`/work-orders/${wo?.id}`}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    {area?.color && (
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: area.color }} />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-bold text-gray-800">{wo?.number}</span>
                        <span className="text-xs font-medium text-gray-500">{area?.name}</span>
                        {phase.status === 'in_progress' && (
                          <span className="text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 font-medium">En proceso</span>
                        )}
                      </div>
                      {vehicle && (
                        <p className="text-xs text-gray-400 mt-0.5 truncate">
                          {vehicle.plate}{vehicle.brand ? ` · ${vehicle.brand}` : ''}{vehicle.model ? ` ${vehicle.model}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="text-xs text-gray-300 shrink-0">Ver OT →</span>
                </Link>
              )
            })}
          </div>
        </div>
      )}

      {/* ── MECÁNICO: mis OTs asignadas ── */}
      {isMechanic && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <p className="font-semibold text-gray-800">Mis OTs asignadas</p>
            <Link href="/taller" className="text-xs text-[#FF7316] hover:underline">Tablero →</Link>
          </div>
          {ots.length === 0 ? (
            <p className="text-sm text-gray-400 py-8 text-center">Sin OTs asignadas actualmente</p>
          ) : (
            <div className="divide-y divide-gray-50">
              {ots.map(ot => (
                <OTRow key={ot.id} ot={ot}
                  accent={ot.status === 'in_execution' ? 'bg-emerald-500' : (ot.deliveryDate && ot.deliveryDate < todayStart) ? 'bg-red-500' : 'bg-blue-400'} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── RECEPCIONISTA: clientes esperando respuesta ── */}
      {isReceptionist && blockedClient.length > 0 && (
        <div className="bg-white border border-amber-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-amber-100 bg-amber-50">
            <p className="font-semibold text-amber-800 text-sm">📞 Clientes que necesitan atención</p>
            <p className="text-xs text-amber-600 mt-0.5">Llama para confirmar, autorizar o informar</p>
          </div>
          <div className="divide-y divide-gray-50">
            {blockedClient.map(ot => (
              <OTRow key={ot.id} ot={ot} accent="bg-amber-400" />
            ))}
          </div>
        </div>
      )}

      {/* ── ENTREGAS (manager, tech_lead, receptionist) ── */}
      {(isManager || isTechLead || isReceptionist) && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <p className="font-semibold text-gray-800">Entregas</p>
            <div className="flex gap-2 text-xs">
              {overdueOTs.length > 0 && (
                <span className="bg-red-100 text-red-700 font-semibold px-2 py-0.5 rounded-full">
                  {overdueOTs.length} vencida{overdueOTs.length !== 1 ? 's' : ''}
                </span>
              )}
              {todayOTs.length > 0 && (
                <span className="bg-amber-100 text-amber-700 font-semibold px-2 py-0.5 rounded-full">
                  {todayOTs.length} hoy
                </span>
              )}
              {readyOTs.filter(o => !o.deliveryDate || o.deliveryDate > todayEnd).length > 0 && (
                <span className="bg-emerald-100 text-emerald-700 font-semibold px-2 py-0.5 rounded-full">
                  {readyOTs.filter(o => !o.deliveryDate || o.deliveryDate > todayEnd).length} lista{readyOTs.filter(o => !o.deliveryDate || o.deliveryDate > todayEnd).length !== 1 ? 's' : ''}
                </span>
              )}
            </div>
          </div>

          {overdueOTs.length === 0 && todayOTs.length === 0 && readyOTs.length === 0 && upcomingOTs.length === 0 ? (
            <p className="text-sm text-gray-400 py-8 text-center">Sin entregas pendientes</p>
          ) : (
            <div className="divide-y divide-gray-50">
              {overdueOTs.map(ot => <OTRow key={ot.id} ot={ot} accent="bg-red-500" />)}
              {todayOTs.map(ot => <OTRow key={ot.id} ot={ot} accent="bg-amber-400" />)}
              {readyOTs.filter(o => !o.deliveryDate || o.deliveryDate > todayEnd).map(ot => (
                <OTRow key={ot.id} ot={ot} accent="bg-emerald-500" />
              ))}
              {upcomingOTs.filter(o => !['ready_for_delivery','quality_control'].includes(o.status)).slice(0, 3).map(ot => (
                <OTRow key={ot.id} ot={ot} accent="bg-blue-300" />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── OPERACIÓN EN VIVO (manager + tech_lead) ── */}
      {isOperational && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

          {/* En ejecución */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">En ejecución</p>
              <span className="text-lg font-bold text-emerald-600">{inExecOTs.length}</span>
            </div>
            <div className="space-y-1.5">
              {inExecOTs.slice(0, 4).map(ot => (
                <Link key={ot.id} href={`/work-orders/${ot.id}`}
                  className="block text-xs text-gray-700 hover:text-[#FF7316] transition-colors truncate">
                  <span className="font-mono font-bold">{ot.number}</span>
                  {ot.vehicle?.plate ? ` · ${ot.vehicle.plate}` : ''}
                  {ot.customer ? ` — ${ot.customer.first_name}` : ''}
                </Link>
              ))}
              {inExecOTs.length > 4 && (
                <Link href="/taller" className="text-xs text-gray-400 hover:text-gray-700">
                  +{inExecOTs.length - 4} más → Tablero
                </Link>
              )}
              {inExecOTs.length === 0 && <p className="text-xs text-gray-300">Sin OTs en ejecución</p>}
            </div>
          </div>

          {/* Diagnóstico / Recibidas */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Diagnóstico / Recibidas</p>
              <span className="text-lg font-bold text-blue-600">{diagOTs.length}</span>
            </div>
            <div className="space-y-1.5">
              {diagOTs.slice(0, 4).map(ot => (
                <Link key={ot.id} href={`/work-orders/${ot.id}`}
                  className="block text-xs text-gray-700 hover:text-[#FF7316] transition-colors">
                  <span className="font-mono font-bold">{ot.number}</span>
                  <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                    {STATUS_LABEL[ot.status as WorkOrderStatus]}
                  </span>
                </Link>
              ))}
              {diagOTs.length === 0 && <p className="text-xs text-gray-300">Sin actividad</p>}
            </div>
          </div>

          {/* Esperando acción */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Esperando acción</p>
              <span className="text-lg font-bold text-amber-600">{pendingOTs.length}</span>
            </div>
            <div className="space-y-1.5">
              {pendingOTs.slice(0, 4).map(ot => (
                <Link key={ot.id} href={`/work-orders/${ot.id}`}
                  className="block text-xs text-gray-700 hover:text-[#FF7316] transition-colors">
                  <span className="font-mono font-bold">{ot.number}</span>
                  <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                    {STATUS_LABEL[ot.status as WorkOrderStatus]}
                  </span>
                </Link>
              ))}
              {pendingOTs.length > 4 && (
                <Link href="/work-orders" className="text-xs text-gray-400 hover:text-gray-700">
                  +{pendingOTs.length - 4} más →
                </Link>
              )}
              {pendingOTs.length === 0 && <p className="text-xs text-gray-300">Sin pendientes</p>}
            </div>
          </div>

          {/* Bloqueadas */}
          <div className={`rounded-xl p-4 border ${blockedOTs.length > 0 ? 'bg-red-50 border-red-200' : 'bg-white border-gray-200'}`}>
            <div className="flex items-center justify-between mb-3">
              <p className={`text-xs font-semibold uppercase tracking-wide ${blockedOTs.length > 0 ? 'text-red-600' : 'text-gray-500'}`}>
                Bloqueadas
              </p>
              <span className={`text-lg font-bold ${blockedOTs.length > 0 ? 'text-red-600' : 'text-gray-300'}`}>
                {blockedOTs.length}
              </span>
            </div>
            <div className="space-y-1.5">
              {blockedOTs.map(ot => (
                <Link key={ot.id} href={`/work-orders/${ot.id}`}
                  className="block text-xs text-red-700 hover:text-red-900 transition-colors">
                  <span className="font-mono font-bold">{ot.number}</span>
                  {' · '}
                  {ot.status === 'blocked_parts' ? '📦 Repuestos'
                    : ot.status === 'blocked_technician' ? '👷 Técnico'
                    : '📞 Cliente'}
                </Link>
              ))}
              {blockedOTs.length === 0 && <p className="text-xs text-gray-300">Sin bloqueos ✓</p>}
            </div>
          </div>
        </div>
      )}

      {/* ── RECEPCIONISTA: recién llegadas ── */}
      {isReceptionist && diagOTs.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <p className="font-semibold text-gray-800 text-sm">🔍 En diagnóstico / recién recibidas</p>
          </div>
          <div className="divide-y divide-gray-50">
            {diagOTs.map(ot => <OTRow key={ot.id} ot={ot} accent="bg-blue-400" />)}
          </div>
        </div>
      )}

      {/* ── KPIs + QUICK ACTIONS ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

        {/* KPIs */}
        <div className="grid grid-cols-2 gap-3">
          {/* OTs: todos los roles */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide">
              {isMechanic ? 'Mis OTs' : 'OTs activas'}
            </p>
            <p className="text-3xl font-bold text-gray-900 mt-1">{ots.length}</p>
            {overdueOTs.length > 0 && (
              <p className="text-xs text-red-500 mt-1">{overdueOTs.length} vencida{overdueOTs.length !== 1 ? 's' : ''}</p>
            )}
          </div>

          {/* Repuestos: manager, tech_lead, bodega */}
          {(isManager || isTechLead || isBodega) && (
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <p className="text-xs text-gray-400 uppercase tracking-wide">Repuestos</p>
              <p className={`text-3xl font-bold mt-1 ${(pendingPartsCount ?? 0) > 0 ? 'text-[#FF7316]' : 'text-gray-900'}`}>
                {pendingPartsCount ?? 0}
              </p>
              <Link href="/bodega" className="text-xs text-[#FF7316] hover:underline mt-1 inline-block">
                Ir a bodega →
              </Link>
            </div>
          )}

          {/* Para entregar hoy: recepcionista */}
          {isReceptionist && (
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <p className="text-xs text-gray-400 uppercase tracking-wide">Para entregar hoy</p>
              <p className={`text-3xl font-bold mt-1 ${todayOTs.length > 0 ? 'text-amber-600' : 'text-gray-200'}`}>
                {todayOTs.length}
              </p>
            </div>
          )}

        </div>

        {/* Quick actions */}
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-sm font-semibold text-gray-700 mb-3">Acciones rápidas</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { href: '/work-orders/new',  label: 'Nueva OT',       icon: '📋', roles: ['owner','admin','shop_manager','technical_lead','receptionist'] },
              { href: '/customers/new',    label: 'Nuevo cliente',  icon: '👤', roles: ['owner','admin','shop_manager','receptionist'] },
              { href: '/vehicles/new',     label: 'Nuevo vehículo', icon: '🚗', roles: ['owner','admin','shop_manager','receptionist'] },
              { href: '/appointments/new', label: 'Nueva cita',     icon: '📅', roles: ['owner','admin','shop_manager','receptionist'] },
              { href: '/taller',           label: 'Tablero taller', icon: '🏭', roles: ['owner','admin','shop_manager','technical_lead','mechanic'] },
              { href: '/bodega',           label: 'Despacho',       icon: '📦', roles: ['owner','admin','shop_manager','parts_manager','bodega'] },
            ]
              .filter(a => a.roles.includes(role))
              .map(a => (
                <Link key={a.href} href={a.href}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-100 hover:border-gray-300 hover:bg-gray-50 transition-all">
                  <span className="text-base leading-none">{a.icon}</span>
                  <span className="font-medium text-xs text-gray-700">{a.label}</span>
                </Link>
              ))}
          </div>
        </div>

        {/* Facturas pendientes: solo owner/admin */}
        {showFinancial && (
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-gray-700">Facturas pendientes</p>
              <Link href="/billing" className="text-xs text-gray-400 hover:underline">Ver todas →</Link>
            </div>
            {(pendingInvoices ?? []).length === 0 ? (
              <p className="text-xs text-gray-300 py-4 text-center">Sin facturas pendientes</p>
            ) : (
              <div className="space-y-2">
                {(pendingInvoices ?? []).map((inv: any) => (
                  <Link key={inv.id} href={`/billing/${inv.id}`}
                    className="flex justify-between items-center py-1.5 px-2 rounded-lg hover:bg-amber-50 transition-colors">
                    <span className="text-xs font-mono font-bold text-gray-700">#{inv.number}</span>
                    <span className="text-xs font-semibold text-amber-700">
                      ${((inv.total ?? 0) - (inv.paid_amount ?? 0)).toLocaleString('es-CO')}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Bodega: acceso directo prominente si no tiene financiero */}
        {isBodega && (
          <Link href="/bodega"
            className="bg-[#FF7316] hover:bg-[#EA580C] text-white rounded-xl p-4 flex flex-col justify-between transition-colors">
            <p className="text-sm font-semibold opacity-90">Despacho de repuestos</p>
            <div>
              <p className="text-4xl font-bold">{pendingPartsCount ?? 0}</p>
              <p className="text-sm opacity-80 mt-0.5">ítem{(pendingPartsCount ?? 0) !== 1 ? 's' : ''} por despachar</p>
            </div>
          </Link>
        )}
      </div>

      {/* ── VEHÍCULOS EN TALLER (gerentes) ── */}
      {isManager && vehiclesInShop.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <div>
              <p className="font-semibold text-gray-800">Vehículos en taller</p>
              <p className="text-xs text-gray-400 mt-0.5">Tiempo de estadía desde recepción</p>
            </div>
            <div className="flex gap-2 text-xs">
              {vehiclesInShop.filter(o => o.daysInShop >= 50).length > 0 && (
                <span className="bg-red-100 text-red-700 font-semibold px-2 py-0.5 rounded-full">
                  {vehiclesInShop.filter(o => o.daysInShop >= 50).length} +50 días
                </span>
              )}
              {vehiclesInShop.filter(o => o.daysInShop >= 30 && o.daysInShop < 50).length > 0 && (
                <span className="bg-amber-100 text-amber-700 font-semibold px-2 py-0.5 rounded-full">
                  {vehiclesInShop.filter(o => o.daysInShop >= 30 && o.daysInShop < 50).length} +30 días
                </span>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <div className="max-h-[320px] overflow-y-auto divide-y divide-gray-50">
              {vehiclesInShop.map(ot => {
                const isRed    = ot.daysInShop >= 50
                const isYellow = ot.daysInShop >= 30 && !isRed
                return (
                  <Link key={ot.id} href={`/work-orders/${ot.id}`}
                    className="flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`w-1.5 h-8 rounded-full shrink-0 ${isRed ? 'bg-red-500' : isYellow ? 'bg-amber-400' : 'bg-gray-200'}`} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-sm font-bold text-gray-800">{ot.number}</span>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                            {STATUS_LABEL[ot.status as WorkOrderStatus]}
                          </span>
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                            isRed ? 'bg-red-100 text-red-700' : isYellow ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-500'
                          }`}>
                            {ot.daysInShop} día{ot.daysInShop !== 1 ? 's' : ''}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5 truncate">
                          {ot.vehicle?.plate}{ot.vehicle?.brand ? ` · ${ot.vehicle.brand}` : ''}{ot.vehicle?.model ? ` ${ot.vehicle.model}` : ''}
                          {ot.customer ? ` — ${ot.customer.first_name} ${ot.customer.last_name}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-gray-300 shrink-0 ml-3">Ver OT →</span>
                  </Link>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
