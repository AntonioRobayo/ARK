import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { STATUS_LABEL, STATUS_COLOR, PRIORITY_COLOR, PRIORITY_LABEL } from '@/lib/work-order-utils'
import type { WorkOrderStatus } from '@/types/database'
import { getTranslations } from 'next-intl/server'
import { LocalDateOnly } from '@/components/local-date'
import { AdBanner } from '@/components/ad-banner'

const STATUS_GROUP_DEFS = [
  { key: 'active',  tKey: 'tabs.active',    statuses: ['draft','received','in_diagnosis','quotation_sent','awaiting_authorization','authorized','in_execution'] },
  { key: 'blocked', tKey: 'tabs.blocked',   statuses: ['blocked_parts','blocked_technician','blocked_customer'] },
  { key: 'ready',   tKey: 'tabs.toDeliver', statuses: ['quality_control','ready_for_delivery','delivered_with_balance'] },
  { key: 'closed',  tKey: 'tabs.closed',    statuses: ['closed','cancelled','warranty'] },
]

export default async function WorkOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string; q?: string; sort?: string }>
}) {
  const { group = 'active', q, sort = 'created_at' } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role')
    .eq('id', user.id)
    .single()
  if (!profile?.tenant_id) redirect('/superadmin')

  const isMechanic = profile.role === 'mechanic'

  // Para mecánicos: obtener IDs de OTs asignadas (legacy ot_assignment + area phases)
  let mechanicOtIds: string[] | null = null
  if (isMechanic) {
    const [{ data: legacyAssignments }, { data: areaAssignments }] = await Promise.all([
      adminClient
        .from('ot_assignment')
        .select('work_order_id')
        .eq('tenant_id', profile.tenant_id)
        .eq('technician_id', user.id)
        .neq('status', 'done')
        .not('work_order_id', 'is', null),
      adminClient
        .from('work_order_area_phase')
        .select('work_order_id')
        .eq('assigned_to_id', user.id)
        .in('status', ['pending', 'in_progress']),
    ])
    const idSet = new Set<string>([
      ...(legacyAssignments ?? []).map((a: any) => a.work_order_id).filter(Boolean),
      ...(areaAssignments ?? []).map((a: any) => a.work_order_id).filter(Boolean),
    ])
    mechanicOtIds = [...idSet]
  }

  const t = await getTranslations('workOrders')

  const STATUS_GROUPS = STATUS_GROUP_DEFS.map(g => ({ ...g, label: t(g.tKey as Parameters<typeof t>[0]) }))
  const activeGroup = STATUS_GROUPS.find(g => g.key === group) ?? STATUS_GROUPS[0]

  // Build filtered query before Promise.all so both run in parallel
  let ordersQuery = adminClient
    .from('work_order')
    .select(`
      id, number, status, priority, created_at, estimated_delivery_at,
      customer:customer_id(first_name, last_name, phone),
      vehicle:vehicle_id(plate, brand, model, year),
      technician:technician_id(first_name, last_name)
    `)
    .eq('tenant_id', profile.tenant_id)
    .in('status', activeGroup.statuses)
    .order(sort === 'delivery' ? 'estimated_delivery_at' : 'created_at', { ascending: sort === 'delivery', nullsFirst: false })
    .limit(50)

  if (isMechanic && mechanicOtIds !== null) {
    if (mechanicOtIds.length === 0) {
      ordersQuery = ordersQuery.in('id', ['__no_match__'])
    } else {
      ordersQuery = ordersQuery.in('id', mechanicOtIds)
    }
  }

  if (q) {
    ordersQuery = ordersQuery.or(`number.ilike.%${q}%`)
  }

  // COUNT per status group (HEAD queries) + current group rows — all in parallel
  const countQueries = STATUS_GROUPS.map(g => {
    let cq = adminClient
      .from('work_order')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', profile.tenant_id)
      .in('status', g.statuses)
    if (isMechanic && mechanicOtIds !== null) {
      cq = mechanicOtIds.length === 0
        ? cq.in('id', ['__no_match__'])
        : cq.in('id', mechanicOtIds)
    }
    return cq
  })

  const [countResults, { data: orders }] = await Promise.all([
    Promise.all(countQueries),
    ordersQuery,
  ])

  const groupCounts = STATUS_GROUPS.reduce<Record<string, number>>((acc, g, i) => {
    acc[g.key] = countResults[i].count ?? 0
    return acc
  }, {})

  const totalCount = Object.values(groupCounts).reduce((s, n) => s + n, 0)

  return (
    <div>
      <AdBanner placementSlug="orders_banner" />

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('title')}</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {isMechanic ? 'Mis OTs asignadas' : t('count', { n: totalCount })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1 bg-gray-100 p-1 rounded-lg text-xs flex-1 sm:flex-none">
            <Link href={`/work-orders?group=${group}&sort=created_at`}
              className={`flex-1 sm:flex-none text-center px-3 py-1.5 rounded font-medium transition-colors ${sort !== 'delivery' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              Fecha ingreso
            </Link>
            <Link href={`/work-orders?group=${group}&sort=delivery`}
              className={`flex-1 sm:flex-none text-center px-3 py-1.5 rounded font-medium transition-colors ${sort === 'delivery' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
              Fecha entrega
            </Link>
          </div>
          {!isMechanic && (
            <Link
              href="/work-orders/new"
              className="bg-[#FF7316] hover:bg-[#EA580C] text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors whitespace-nowrap"
            >
              {t('newBtn')}
            </Link>
          )}
        </div>
      </div>

      {/* Tabs por grupo */}
      <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 mb-6">
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl w-fit min-w-full sm:min-w-0">
          {STATUS_GROUPS.map(g => (
            <Link
              key={g.key}
              href={`/work-orders?group=${g.key}`}
              className={`whitespace-nowrap px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                group === g.key
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {g.label}
              {groupCounts[g.key] > 0 && (
                <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full ${
                  group === g.key ? 'bg-slate-100 text-slate-600' : 'bg-gray-200 text-gray-500'
                }`}>
                  {groupCounts[g.key]}
                </span>
              )}
            </Link>
          ))}
        </div>
      </div>

      {/* Lista vacía */}
      {!orders || orders.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <p className="text-4xl mb-3">📋</p>
          <p className="font-medium text-gray-500">{t('empty')}</p>
          <Link href="/work-orders/new" className="text-slate-600 text-sm hover:underline mt-2 inline-block">
            {t('createFirst')}
          </Link>
        </div>
      ) : (
        <>
          {/* Cards — móvil */}
          <div className="flex flex-col gap-2 md:hidden">
            {orders.map((ot: any) => (
              <Link
                key={ot.id}
                href={`/work-orders/${ot.id}`}
                className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex flex-col gap-1.5 hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-800 text-sm">{ot.number}</span>
                  <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                    {STATUS_LABEL[ot.status as WorkOrderStatus]}
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-medium text-gray-900 text-sm">{ot.vehicle?.plate ?? '—'}</span>
                  <span className="text-xs text-gray-400 truncate">{ot.vehicle?.brand} {ot.vehicle?.model} {ot.vehicle?.year}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                  <span>{ot.customer?.first_name} {ot.customer?.last_name}</span>
                  {ot.estimated_delivery_at ? (
                    <span className="text-amber-600 font-medium shrink-0">
                      <LocalDateOnly date={ot.estimated_delivery_at} options={{ day:'2-digit', month:'short' }} />
                    </span>
                  ) : (
                    <span className="text-gray-300">Sin fecha entrega</span>
                  )}
                </div>
              </Link>
            ))}
          </div>

          {/* Tabla — desktop */}
          <div className="hidden md:block bg-white rounded-xl border border-gray-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-3 font-medium text-gray-500">{t('table.ot')}</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-500">{t('table.status')}</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-500">{t('table.vehicle')}</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-500">{t('table.customer')}</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-500">{t('table.technician')}</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-500">{t('table.priority')}</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-500">{t('table.date')}</th>
                  <th className="text-left px-4 py-3 font-medium text-gray-500">Entrega</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((ot: any) => (
                  <tr key={ot.id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/work-orders/${ot.id}`} className="font-mono font-semibold text-slate-800 hover:text-slate-600">
                        {ot.number}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
                        {STATUS_LABEL[ot.status as WorkOrderStatus]}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-gray-900">{ot.vehicle?.plate ?? '—'}</div>
                      <div className="text-xs text-gray-400">{ot.vehicle?.brand} {ot.vehicle?.model} {ot.vehicle?.year}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-gray-900">{ot.customer?.first_name} {ot.customer?.last_name}</div>
                      <div className="text-xs text-gray-400">{ot.customer?.phone}</div>
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {ot.technician
                        ? `${ot.technician.first_name} ${ot.technician.last_name ?? ''}`
                        : <span className="text-gray-300">{t('unassigned')}</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${PRIORITY_COLOR[ot.priority ?? 'normal']}`}>
                        {PRIORITY_LABEL[ot.priority ?? 'normal']}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-400 text-xs">
                      <LocalDateOnly date={ot.created_at} options={{ day:'2-digit', month:'short' }} />
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {ot.estimated_delivery_at ? (
                        <span className="text-amber-600 font-medium">
                          <LocalDateOnly date={ot.estimated_delivery_at} options={{ day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }} />
                        </span>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
