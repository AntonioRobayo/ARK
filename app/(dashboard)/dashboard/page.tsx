import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { STATUS_COLOR, STATUS_LABEL } from '@/lib/work-order-utils'
import type { WorkOrderStatus } from '@/types/database'
import { LocalDateOnly } from '@/components/local-date'
import { AdBanner } from '@/components/ad-banner'

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: myProfile } = await adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single()
  if (!myProfile?.tenant_id) redirect('/superadmin')
  const tenantId = myProfile.tenant_id

  const now = new Date()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
  const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0)
  const todayEnd   = new Date(now); todayEnd.setHours(23, 59, 59, 999)

  const [
    { data: rawOTs },
    { count: pendingPartsCount },
    { data: revenueData },
    { data: pendingInvoices },
  ] = await Promise.all([
    adminClient.from('work_order')
      .select('id, number, status, priority, created_at, estimated_delivery_at, customer:customer_id(first_name, last_name), vehicle:vehicle_id(plate, brand, model)')
      .eq('tenant_id', tenantId)
      .not('status', 'in', '("closed","cancelled","delivered_with_balance")')
      .order('estimated_delivery_at', { ascending: true, nullsFirst: false }),
    adminClient.from('ot_part_request')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('status', 'pending'),
    adminClient.from('invoice')
      .select('total, paid_amount')
      .eq('tenant_id', tenantId)
      .gte('created_at', startOfMonth)
      .eq('status', 'paid'),
    adminClient.from('invoice')
      .select('id, number, total, paid_amount')
      .eq('tenant_id', tenantId)
      .in('status', ['issued', 'partially_paid'])
      .order('created_at', { ascending: false })
      .limit(5),
  ])

  const ots = (rawOTs ?? []).map((ot: any) => ({
    ...ot,
    customer: Array.isArray(ot.customer) ? ot.customer[0] : ot.customer,
    vehicle:  Array.isArray(ot.vehicle)  ? ot.vehicle[0]  : ot.vehicle,
    deliveryDate: ot.estimated_delivery_at ? new Date(ot.estimated_delivery_at) : null,
  }))

  // Classification
  const overdueOTs   = ots.filter(o => o.deliveryDate && o.deliveryDate < todayStart)
  const todayOTs     = ots.filter(o => o.deliveryDate && o.deliveryDate >= todayStart && o.deliveryDate <= todayEnd)
  const upcomingOTs  = ots.filter(o => o.deliveryDate && o.deliveryDate > todayEnd)
  const readyOTs     = ots.filter(o => ['ready_for_delivery', 'quality_control'].includes(o.status))
  const blockedOTs   = ots.filter(o => (o.status as string).startsWith('blocked'))
  const inProgOTs    = ots.filter(o => ['in_execution', 'in_diagnosis', 'received'].includes(o.status))
  const pendingOTs   = ots.filter(o => ['authorized', 'quotation_sent', 'awaiting_authorization'].includes(o.status))
  const draftOTs     = ots.filter(o => o.status === 'draft')

  const monthRev      = (revenueData ?? []).reduce((s, i) => s + (i.total ?? 0), 0)
  const pendingBalance = (pendingInvoices ?? []).reduce((s, i) => s + ((i.total ?? 0) - (i.paid_amount ?? 0)), 0)

  const hasAlerts = overdueOTs.length > 0 || blockedOTs.length > 0 || (pendingPartsCount ?? 0) > 0

  function daysOverdue(date: Date) {
    return Math.floor((todayStart.getTime() - date.getTime()) / 86400000)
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
        <Link href="/work-orders/new"
          className="bg-[#FF7316] hover:bg-[#EA580C] text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
          + Nueva OT
        </Link>
      </div>

      {/* ── ALERTAS ── */}
      {hasAlerts && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex flex-wrap gap-4 items-center">
          <span className="text-red-600 font-bold text-sm uppercase tracking-wide shrink-0">⚠ Alertas</span>
          {overdueOTs.length > 0 && (
            <span className="text-sm text-red-700 font-medium">
              🕐 {overdueOTs.length} entrega{overdueOTs.length !== 1 ? 's' : ''} vencida{overdueOTs.length !== 1 ? 's' : ''}
            </span>
          )}
          {blockedOTs.length > 0 && (
            <Link href="/work-orders?status=blocked" className="text-sm text-red-700 font-medium hover:underline">
              🔴 {blockedOTs.length} OT{blockedOTs.length !== 1 ? 's' : ''} bloqueada{blockedOTs.length !== 1 ? 's' : ''}
            </Link>
          )}
          {(pendingPartsCount ?? 0) > 0 && (
            <Link href="/bodega" className="text-sm text-red-700 font-medium hover:underline">
              📦 {pendingPartsCount} repuesto{(pendingPartsCount ?? 0) !== 1 ? 's' : ''} pendiente{(pendingPartsCount ?? 0) !== 1 ? 's' : ''} en bodega
            </Link>
          )}
        </div>
      )}

      {/* ── ENTREGAS ── */}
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
            {readyOTs.length > 0 && (
              <span className="bg-emerald-100 text-emerald-700 font-semibold px-2 py-0.5 rounded-full">
                {readyOTs.length} listas
              </span>
            )}
          </div>
        </div>

        {overdueOTs.length === 0 && todayOTs.length === 0 && readyOTs.length === 0 && upcomingOTs.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">Sin entregas pendientes</p>
        ) : (
          <div className="divide-y divide-gray-50">
            {/* Vencidas */}
            {overdueOTs.map(ot => (
              <Link key={ot.id} href={`/work-orders/${ot.id}`}
                className="flex items-center justify-between px-4 py-3 hover:bg-red-50/50 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1.5 h-8 rounded-full bg-red-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-bold text-gray-800">{ot.number}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                        {STATUS_LABEL[ot.status as WorkOrderStatus]}
                      </span>
                      <span className="text-xs font-bold text-red-600 bg-red-100 px-2 py-0.5 rounded-full">
                        {daysOverdue(ot.deliveryDate!)}d de retraso
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5 truncate">
                      {ot.vehicle?.plate}{ot.vehicle?.brand ? ` · ${ot.vehicle.brand}` : ''}{ot.vehicle?.model ? ` ${ot.vehicle.model}` : ''}
                      {ot.customer ? ` — ${ot.customer.first_name} ${ot.customer.last_name}` : ''}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-red-500 font-medium shrink-0 ml-3">
                  <LocalDateOnly date={ot.estimated_delivery_at} options={{ day: '2-digit', month: 'short' }} />
                </p>
              </Link>
            ))}

            {/* Hoy */}
            {todayOTs.map(ot => (
              <Link key={ot.id} href={`/work-orders/${ot.id}`}
                className="flex items-center justify-between px-4 py-3 hover:bg-amber-50/50 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1.5 h-8 rounded-full bg-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-bold text-gray-800">{ot.number}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                        {STATUS_LABEL[ot.status as WorkOrderStatus]}
                      </span>
                      <span className="text-xs font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">Hoy</span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5 truncate">
                      {ot.vehicle?.plate}{ot.vehicle?.brand ? ` · ${ot.vehicle.brand}` : ''}{ot.vehicle?.model ? ` ${ot.vehicle.model}` : ''}
                      {ot.customer ? ` — ${ot.customer.first_name} ${ot.customer.last_name}` : ''}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-amber-600 font-medium shrink-0 ml-3">
                  <LocalDateOnly date={ot.estimated_delivery_at} options={{ hour: '2-digit', minute: '2-digit' }} />
                </p>
              </Link>
            ))}

            {/* Listas sin fecha o con fecha futura */}
            {readyOTs
              .filter(ot => !ot.deliveryDate || ot.deliveryDate > todayEnd)
              .map(ot => (
                <Link key={ot.id} href={`/work-orders/${ot.id}`}
                  className="flex items-center justify-between px-4 py-3 hover:bg-emerald-50/50 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-1.5 h-8 rounded-full bg-emerald-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-bold text-gray-800">{ot.number}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                          {STATUS_LABEL[ot.status as WorkOrderStatus]}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5 truncate">
                        {ot.vehicle?.plate}{ot.vehicle?.brand ? ` · ${ot.vehicle.brand}` : ''}{ot.vehicle?.model ? ` ${ot.vehicle.model}` : ''}
                        {ot.customer ? ` — ${ot.customer.first_name} ${ot.customer.last_name}` : ''}
                      </p>
                    </div>
                  </div>
                  {ot.estimated_delivery_at && (
                    <p className="text-xs text-emerald-600 font-medium shrink-0 ml-3">
                      <LocalDateOnly date={ot.estimated_delivery_at} options={{ day: '2-digit', month: 'short' }} />
                    </p>
                  )}
                </Link>
              ))}

            {/* Próximas con fecha */}
            {upcomingOTs
              .filter(ot => !['ready_for_delivery','quality_control'].includes(ot.status))
              .slice(0, 3)
              .map(ot => (
                <Link key={ot.id} href={`/work-orders/${ot.id}`}
                  className="flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-1.5 h-8 rounded-full bg-blue-300 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-bold text-gray-800">{ot.number}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                          {STATUS_LABEL[ot.status as WorkOrderStatus]}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5 truncate">
                        {ot.vehicle?.plate}{ot.vehicle?.brand ? ` · ${ot.vehicle.brand}` : ''}{ot.vehicle?.model ? ` ${ot.vehicle.model}` : ''}
                        {ot.customer ? ` — ${ot.customer.first_name} ${ot.customer.last_name}` : ''}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-blue-500 font-medium shrink-0 ml-3">
                    <LocalDateOnly date={ot.estimated_delivery_at} options={{ day: '2-digit', month: 'short' }} />
                  </p>
                </Link>
              ))}
          </div>
        )}
      </div>

      {/* ── OPERACIÓN EN VIVO ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

        {/* En ejecución */}
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">En ejecución</p>
            <span className="text-lg font-bold text-emerald-600">{inProgOTs.filter(o => o.status === 'in_execution').length}</span>
          </div>
          <div className="space-y-1.5">
            {inProgOTs.filter(o => o.status === 'in_execution').slice(0, 4).map(ot => (
              <Link key={ot.id} href={`/work-orders/${ot.id}`}
                className="block text-xs text-gray-700 hover:text-[#FF7316] transition-colors truncate">
                <span className="font-mono font-bold">{ot.number}</span>
                {ot.vehicle?.plate ? ` · ${ot.vehicle.plate}` : ''}
                {ot.customer ? ` — ${ot.customer.first_name}` : ''}
              </Link>
            ))}
            {inProgOTs.filter(o => o.status === 'in_execution').length > 4 && (
              <Link href="/taller" className="text-xs text-gray-400 hover:text-gray-700">
                +{inProgOTs.filter(o => o.status === 'in_execution').length - 4} más → Tablero
              </Link>
            )}
            {inProgOTs.filter(o => o.status === 'in_execution').length === 0 && (
              <p className="text-xs text-gray-300">Sin OTs en ejecución</p>
            )}
          </div>
        </div>

        {/* En diagnóstico / Recibidas */}
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Diagnóstico / Recibidas</p>
            <span className="text-lg font-bold text-blue-600">
              {inProgOTs.filter(o => ['in_diagnosis','received'].includes(o.status)).length}
            </span>
          </div>
          <div className="space-y-1.5">
            {inProgOTs.filter(o => ['in_diagnosis','received'].includes(o.status)).slice(0, 4).map(ot => (
              <Link key={ot.id} href={`/work-orders/${ot.id}`}
                className="block text-xs text-gray-700 hover:text-[#FF7316] transition-colors">
                <span className="font-mono font-bold">{ot.number}</span>
                <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                  {STATUS_LABEL[ot.status as WorkOrderStatus]}
                </span>
              </Link>
            ))}
            {inProgOTs.filter(o => ['in_diagnosis','received'].includes(o.status)).length === 0 && (
              <p className="text-xs text-gray-300">Sin actividad</p>
            )}
          </div>
        </div>

        {/* Pendientes (cotización / autorización / por iniciar) */}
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
            {pendingOTs.length === 0 && (
              <p className="text-xs text-gray-300">Sin pendientes</p>
            )}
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
                {ot.status === 'blocked_parts'
                  ? '📦 Repuestos'
                  : ot.status === 'blocked_technician'
                    ? '👷 Técnico'
                    : '📞 Cliente'}
              </Link>
            ))}
            {blockedOTs.length === 0 && (
              <p className="text-xs text-gray-300">Sin bloqueos ✓</p>
            )}
          </div>
        </div>
      </div>

      {/* ── KPIs + Quick actions + Invoices ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

        {/* KPIs */}
        <div className="grid grid-cols-2 gap-3 lg:col-span-1">
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide">OTs activas</p>
            <p className="text-3xl font-bold text-gray-900 mt-1">{ots.length}</p>
            {draftOTs.length > 0 && (
              <p className="text-xs text-gray-400 mt-1">{draftOTs.length} en borrador</p>
            )}
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Repuestos</p>
            <p className="text-3xl font-bold text-gray-900 mt-1">{pendingPartsCount ?? 0}</p>
            <Link href="/bodega" className="text-xs text-[#FF7316] hover:underline mt-1 inline-block">
              Ir a bodega →
            </Link>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Ingresos mes</p>
            <p className="text-xl font-bold text-gray-900 mt-1">${monthRev.toLocaleString('es-CO')}</p>
            <p className="text-xs text-gray-400 mt-1">{(revenueData ?? []).length} facturas pagadas</p>
          </div>
          <Link href="/billing" className="bg-white border border-gray-200 rounded-xl p-4 hover:border-gray-300 transition-colors">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Saldo pendiente</p>
            <p className="text-xl font-bold text-amber-600 mt-1">${pendingBalance.toLocaleString('es-CO')}</p>
            <p className="text-xs text-gray-400 mt-1">{(pendingInvoices ?? []).length} facturas abiertas</p>
          </Link>
        </div>

        {/* Quick actions */}
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-sm font-semibold text-gray-700 mb-3">Acciones rápidas</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { href: '/work-orders/new',  label: 'Nueva OT',      icon: '📋' },
              { href: '/customers/new',    label: 'Nuevo cliente', icon: '👤' },
              { href: '/vehicles/new',     label: 'Nuevo vehículo',icon: '🚗' },
              { href: '/appointments/new', label: 'Nueva cita',    icon: '📅' },
              { href: '/taller',           label: 'Tablero taller',icon: '🏭' },
              { href: '/bodega',           label: 'Despacho',      icon: '📦' },
            ].map(a => (
              <Link key={a.href} href={a.href}
                className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-100 hover:border-gray-300 hover:bg-gray-50 transition-all text-sm text-gray-700">
                <span className="text-base leading-none">{a.icon}</span>
                <span className="font-medium text-xs">{a.label}</span>
              </Link>
            ))}
          </div>
        </div>

        {/* Facturas pendientes */}
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-gray-700">Facturas pendientes</p>
            <Link href="/billing" className="text-xs text-gray-400 hover:underline">Ver todas →</Link>
          </div>
          {(pendingInvoices ?? []).length === 0 ? (
            <p className="text-xs text-gray-300 py-4 text-center">Sin facturas pendientes</p>
          ) : (
            <div className="space-y-2">
              {pendingInvoices!.map((inv: any) => (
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
      </div>
    </div>
  )
}
