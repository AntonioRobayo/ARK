import { createPortalClient } from '@/lib/supabase/portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUnlockedVehicleIds } from '@/lib/portal-license'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import type { WorkOrderStatus } from '@/types/database'
import { AdBanner } from '@/components/ad-banner'
import { IncomingTransfer } from './transfers/IncomingTransfer'

const ACTIVE_STATUSES: WorkOrderStatus[] = [
  'received', 'in_diagnosis', 'quotation_sent', 'awaiting_authorization',
  'authorized', 'in_execution', 'blocked_parts', 'blocked_technician',
  'blocked_customer', 'quality_control', 'ready_for_delivery', 'delivered_with_balance',
]

const CUSTOMER_STAGE: Record<string, { label: string; color: string }> = {
  received:               { label: 'Recibido en el taller',       color: 'bg-blue-50 text-blue-700' },
  in_diagnosis:           { label: 'En revisión',                  color: 'bg-purple-50 text-purple-700' },
  quotation_sent:         { label: 'Revisando cotización',         color: 'bg-yellow-50 text-yellow-700' },
  awaiting_authorization: { label: 'Pendiente de aprobación',      color: 'bg-orange-50 text-orange-700' },
  authorized:             { label: 'Aprobado',                     color: 'bg-emerald-50 text-emerald-700' },
  in_execution:           { label: 'En reparación',                color: 'bg-blue-50 text-blue-800' },
  blocked_parts:          { label: 'En reparación',                color: 'bg-blue-50 text-blue-800' },
  blocked_technician:     { label: 'En reparación',                color: 'bg-blue-50 text-blue-800' },
  blocked_customer:       { label: 'En reparación',                color: 'bg-blue-50 text-blue-800' },
  quality_control:        { label: 'Revisión final',               color: 'bg-teal-50 text-teal-700' },
  ready_for_delivery:     { label: '¡Listo para retirar!',         color: 'bg-green-50 text-green-700' },
  delivered_with_balance: { label: 'Entregado',                    color: 'bg-gray-100 text-gray-700' },
}

function docChip(label: string, dateStr: string | null) {
  if (!dateStr) {
    return { label, text: 'Sin registrar', cls: 'bg-gray-50 text-gray-400 border-gray-200' }
  }
  const expiry = new Date(`${dateStr}T00:00:00`)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Math.round((expiry.getTime() - today.getTime()) / 86400000)
  const formatted = expiry.toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' })
  if (days < 0) return { label, text: `Vencido · ${formatted}`, cls: 'bg-red-50 text-red-700 border-red-200' }
  if (days <= 30) return { label, text: `${formatted} · ${days}d`, cls: 'bg-orange-50 text-orange-700 border-orange-200' }
  return { label, text: formatted, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
}

export default async function PortalHomePage() {
  const supabase = await createPortalClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user?.email) redirect('/portal/auth')

  const adminClient = createAdminClient()

  // Try by app_user_id first (populated after first login with new auth flow),
  // then fall back to email for customers who haven't re-authenticated yet.
  let { data: customers } = await adminClient
    .from('customer')
    .select('id, first_name, last_name, tenant_id')
    .eq('app_user_id', user.id)
    .is('deleted_at', null)

  if ((!customers || customers.length === 0) && user.email) {
    const { data: byEmail } = await adminClient
      .from('customer')
      .select('id, first_name, last_name, tenant_id')
      .eq('email', user.email)
      .is('deleted_at', null)
    customers = byEmail
  }

  const customerList = customers ?? []
  const customerIds = customerList.map((c: any) => c.id)
  const tenantIds = [...new Set(customerList.map((c: any) => c.tenant_id as string))]

  let vehicles: any[] = []
  let activeOTs: any[] = []
  let tenantMap: Record<string, string> = {}
  let vehicleCustomerMap: Record<string, string[]> = {} // vehicleId → [customerId, ...]
  const latestMileage: Record<string, { mileage: number; recorded_at: string }> = {}

  if (customerIds.length > 0) {
    const [{ data: vcLinks }, { data: tData }] = await Promise.all([
      adminClient
        .from('vehicle_customer')
        .select('vehicle_id, customer_id')
        .in('customer_id', customerIds),
      adminClient
        .from('tenants')
        .select('id, name')
        .in('id', tenantIds),
    ])

    // Build vehicle→customers map and get unique vehicle IDs
    const links = vcLinks ?? []
    for (const link of links) {
      if (!vehicleCustomerMap[link.vehicle_id]) vehicleCustomerMap[link.vehicle_id] = []
      vehicleCustomerMap[link.vehicle_id].push(link.customer_id)
    }
    const vehicleIds = Object.keys(vehicleCustomerMap)

    if (vehicleIds.length > 0) {
      const [{ data: vData }, { data: mileageRows }, { data: otData }] = await Promise.all([
        adminClient
          .from('vehicle')
          .select('id, plate, brand, model, year, color, vehicle_type, soat_expiry_date, tecnomecanica_expiry_date')
          .in('id', vehicleIds)
          .order('created_at', { ascending: false }),
        adminClient
          .from('vehicle_mileage_log')
          .select('vehicle_id, mileage, recorded_at')
          .in('vehicle_id', vehicleIds)
          .order('recorded_at', { ascending: false }),
        adminClient
          .from('work_order')
          .select('id, number, status, vehicle_id, tenant_id, vehicle:vehicle_id(plate, brand, model)')
          .in('vehicle_id', vehicleIds)
          .in('status', ACTIVE_STATUSES)
          .order('created_at', { ascending: false }),
      ])
      activeOTs = otData ?? []
      vehicles = vData ?? []
      for (const row of mileageRows ?? []) {
        if (!latestMileage[row.vehicle_id]) latestMileage[row.vehicle_id] = row
      }
    }

    tenantMap = Object.fromEntries((tData ?? []).map((t: any) => [t.id, t.name]))
  }

  const { data: incoming } = await adminClient
    .from('vehicle_transfer')
    .select('id, from_email, vehicle:vehicle_id(plate, brand, model)')
    .eq('to_user_id', user.id)
    .eq('status', 'pending')

  // Orders where the workshop is waiting for an answer
  const waiting = new Set<string>()
  if (activeOTs.length > 0) {
    const otIds = activeOTs.map((o: any) => o.id as string)
    const [{ data: findingRows }, { data: quotationRows }] = await Promise.all([
      adminClient.from('work_order_finding').select('work_order_id').in('work_order_id', otIds).not('notified_at', 'is', null).is('customer_response', null),
      adminClient.from('quotation').select('work_order_id, quotation_item(customer_response)').in('work_order_id', otIds).eq('status', 'sent'),
    ])
    for (const f of findingRows ?? []) waiting.add(f.work_order_id)
    for (const q of (quotationRows ?? []) as any[]) {
      if ((q.quotation_item ?? []).every((i: any) => !i.customer_response)) waiting.add(q.work_order_id)
    }
  }

  // A vehicle can come from a workshop that is not among the user's own customer records
  const missingTenants = [...new Set(activeOTs.map((o: any) => o.tenant_id as string))].filter((id) => !tenantMap[id])
  if (missingTenants.length > 0) {
    const { data: extra } = await adminClient.from('tenants').select('id, name').in('id', missingTenants)
    for (const t of extra ?? []) tenantMap[t.id] = t.name
  }

  const unlocked = await getUnlockedVehicleIds(adminClient, user.id, user.email!)

  const customerTenantMap = Object.fromEntries(customerList.map((c: any) => [c.id, c.tenant_id]))
  const multiTenant = tenantIds.length > 1

  const firstName = (customerList[0] as any)?.first_name

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">
          {firstName ? `Hola, ${firstName}` : 'Mi portal'}
        </h1>
        <p className="text-sm text-gray-500 mt-1">{user.email}</p>
      </div>

      <AdBanner placementSlug="client_portal_home" />
      {(incoming ?? []).map((t: any) => {
        const v = Array.isArray(t.vehicle) ? t.vehicle[0] : t.vehicle
        return (
          <IncomingTransfer
            key={t.id}
            id={t.id}
            fromEmail={t.from_email}
            vehicle={`${v?.plate?.toUpperCase() ?? ''} ${v?.brand ?? ''} ${v?.model ?? ''}`.trim()}
          />
        )
      })}

      {/* Active OTs — most prominent section */}
      {activeOTs.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-3">En el taller ahora</h2>
          <div className="space-y-3">
            {activeOTs.map((ot: any) => {
              const vehicle = Array.isArray(ot.vehicle) ? ot.vehicle[0] : ot.vehicle
              const stage = CUSTOMER_STAGE[ot.status]
              const isReady = ot.status === 'ready_for_delivery'
              const shopName = tenantMap[(ot as any).tenant_id]
              return (
                <Link
                  key={ot.id}
                  href={`/portal/ot/${ot.id}`}
                  className={`block rounded-2xl border p-4 transition-all hover:shadow-sm ${
                    isReady
                      ? 'border-green-300 bg-green-50'
                      : 'border-gray-200 bg-white hover:border-orange-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {isReady && <span className="text-xl">✅</span>}
                      <div>
                        <p className="font-bold text-gray-900">
                          {vehicle?.plate?.toUpperCase() ?? '—'}
                          <span className="text-sm font-normal text-gray-500 ml-2">
                            {vehicle?.brand} {vehicle?.model}
                          </span>
                        </p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {ot.number}
                          {shopName && <span className="ml-1.5">· {shopName}</span>}
                        </p>
                        {waiting.has(ot.id) && (
                          <p className="text-xs font-semibold text-orange-600 mt-1">Esperan tu respuesta →</p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {stage && (
                        <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${stage.color}`}>
                          {stage.label}
                        </span>
                      )}
                      <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        </div>
      )}

      {/* Quick nav */}
      <div className="flex gap-3 mb-6">
        <a href="/portal" className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl border-2 border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:border-orange-300 hover:shadow-sm transition-all">
          🚗 <span>Mis vehículos</span>
        </a>
        <a href="/portal/appointments" className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl border-2 border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:border-orange-300 hover:shadow-sm transition-all">
          📅 <span>Mis citas</span>
        </a>
        <a href="/portal/history" className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl border-2 border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:border-orange-300 hover:shadow-sm transition-all">
          🔎 <span>Historial</span>
        </a>
      </div>

      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-gray-900">Mis vehículos</h2>
        {vehicles.length > 1 && (
          <Link href="/portal/license" className="text-sm font-semibold text-orange-600 hover:underline">Mi licencia</Link>
        )}
      </div>

      {vehicles.length === 0 ? (
        <div className="rounded-2xl border border-gray-100 bg-gray-50 p-8 text-center">
          <div className="text-4xl mb-3">🚗</div>
          <p className="font-semibold text-gray-700 mb-1">No encontramos vehículos vinculados a tu correo</p>
          <p className="text-sm text-gray-500">Contacta al taller para vincular tu vehículo a esta cuenta.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {vehicles.map((v: any) => {
            const linkedCustomerIds = vehicleCustomerMap[v.id] ?? []
            const linkedTenantIds = [...new Set(linkedCustomerIds.map((cid: string) => customerTenantMap[cid]).filter(Boolean))]
            const vShopNames = multiTenant ? linkedTenantIds.map((tid: string) => tenantMap[tid]).filter(Boolean) : []
            const km = latestMileage[v.id]
            const chips = [
              docChip('SOAT', v.soat_expiry_date),
              docChip('Tecnomecánica', v.tecnomecanica_expiry_date),
            ]
            return (
            <Link
              key={v.id}
              href={`/portal/vehicles/${v.id}`}
              className="block p-4 rounded-2xl border border-gray-200 bg-white hover:border-orange-300 hover:shadow-sm transition-all"
            >
              <div className="flex items-center gap-4">
                <div className="flex-shrink-0">
                  <div className="px-3 py-1.5 rounded-lg border-2 font-mono font-bold text-base tracking-widest text-gray-900 bg-gray-50 min-w-[90px] text-center" style={{ borderColor: '#FF7316' }}>
                    {v.plate?.toUpperCase() ?? '—'}
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{v.brand} {v.model}</p>
                  <p className="text-sm text-gray-500">
                    {v.year ? `${v.year}` : ''}{v.color ? ` · ${v.color}` : ''}
                    {vShopNames.length > 0 && (
                      <span className="block text-xs text-gray-400 mt-0.5">{vShopNames.join(' · ')}</span>
                    )}
                  </p>
                </div>
                <svg className="flex-shrink-0 w-5 h-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </div>
              {!unlocked.has(v.id) ? (
                <p className="mt-3 pt-3 border-t border-gray-100 text-xs font-semibold text-amber-700">
                  🔒 Historial y alertas bloqueados · sus órdenes siguen activas
                </p>
              ) : (
              <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-3 gap-2">
                {chips.map((c) => (
                  <div key={c.label} className={`rounded-xl border px-3 py-2 ${c.cls}`}>
                    <p className="text-[10px] font-semibold uppercase tracking-wide opacity-70">{c.label}</p>
                    <p className="text-xs font-semibold mt-0.5">{c.text}</p>
                  </div>
                ))}
                <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-gray-700">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Kilometraje</p>
                  <p className="text-xs font-semibold mt-0.5">
                    {km ? (
                      <>
                        {km.mileage.toLocaleString('es-CO')} km
                        <span className="font-normal text-gray-400">
                          {' · '}{new Date(km.recorded_at).toLocaleDateString('es', { day: '2-digit', month: 'short' })}
                        </span>
                      </>
                    ) : (
                      <span className="text-gray-400 font-normal">Sin registrar</span>
                    )}
                  </p>
                </div>
              </div>
              )}
            </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
