import { createPortalClient } from '@/lib/supabase/portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { STATUS_LABEL, STATUS_COLOR, formatOtNumber } from '@/lib/work-order-utils'
import type { WorkOrderStatus } from '@/types/database'
import { recordCustomerMileage, updateVehicleDocDates } from './actions'
import { AdBanner } from '@/components/ad-banner'
import { TransferSection } from '../../transfers/TransferSection'
import { getUnlockedVehicleIds } from '@/lib/portal-license'
import { NumberInput } from '@/components/ui/NumberInput'

// A locked vehicle still shows its open orders: approvals never depend on the license
const OPEN_STATUSES: string[] = [
  'received', 'in_diagnosis', 'quotation_sent', 'awaiting_authorization',
  'authorized', 'in_execution', 'blocked_parts', 'blocked_technician',
  'blocked_customer', 'quality_control', 'ready_for_delivery', 'delivered_with_balance',
]

interface WorkOrderRow {
  id: string
  number: string
  status: WorkOrderStatus
  created_at: string
  closed_at: string | null
  technician: { first_name: string; last_name: string | null } | null
}

interface VehicleRow {
  id: string
  plate: string | null
  brand: string
  model: string
  year: number | null
  color: string | null
  vehicle_type: string
  soat_expiry_date: string | null
  tecnomecanica_expiry_date: string | null
}

function getDocAlert(dateStr: string | null): { level: 'expired' | 'warning' | null; daysLeft: number } {
  if (!dateStr) return { level: null, daysLeft: Infinity }
  const expiry = new Date(`${dateStr}T00:00:00`)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  expiry.setHours(0, 0, 0, 0)
  const daysLeft = Math.floor((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  if (daysLeft < 0) return { level: 'expired', daysLeft }
  if (daysLeft <= 30) return { level: 'warning', daysLeft }
  return { level: null, daysLeft }
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' })
}

export default async function VehicleHistoryPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const supabase = await createPortalClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) redirect('/portal/auth')

  const adminClient = createAdminClient()

  // Find all customers for this user (cross-tenant)
  const { data: userCustomers } = await adminClient
    .from('customer')
    .select('id')
    .eq('email', user.email)
    .is('deleted_at', null)

  const userCustomerIds = (userCustomers ?? []).map((c: any) => c.id)
  if (userCustomerIds.length === 0) notFound()

  // Fetch vehicle + verify ownership + mileage log in parallel
  const [{ data: vehicle }, { data: vcLink }, { data: mileageLogs }] = await Promise.all([
    adminClient
      .from('vehicle')
      .select('id, plate, brand, model, year, color, vehicle_type, customer_id, soat_expiry_date, tecnomecanica_expiry_date')
      .eq('id', id)
      .single(),
    adminClient
      .from('vehicle_customer')
      .select('customer_id')
      .eq('vehicle_id', id)
      .in('customer_id', userCustomerIds)
      .limit(1)
      .maybeSingle(),
    adminClient
      .from('vehicle_mileage_log')
      .select('mileage, recorded_at, source')
      .eq('vehicle_id', id)
      .order('recorded_at', { ascending: false })
      .limit(5),
  ])

  if (!vehicle || !vcLink) notFound()

  const vRow = vehicle as VehicleRow

  const { data: pendingTransfer } = await adminClient
    .from('vehicle_transfer')
    .select('id, to_email')
    .eq('vehicle_id', id)
    .eq('from_user_id', user.id)
    .eq('status', 'pending')
    .maybeSingle()

  const { data: workOrders } = await adminClient
    .from('work_order')
    .select('id, number, status, created_at, closed_at, technician:technician_id(first_name, last_name)')
    .eq('vehicle_id', id)
    .order('created_at', { ascending: false })

  const unlocked = await getUnlockedVehicleIds(adminClient, user.id, user.email)
  const locked = !unlocked.has(id)

  const allOrders = (workOrders ?? []) as unknown as WorkOrderRow[]
  const orders = locked ? allOrders.filter((o) => OPEN_STATUSES.includes(o.status)) : allOrders

  const soatAlert = getDocAlert(vRow.soat_expiry_date)
  const tecnoAlert = getDocAlert(vRow.tecnomecanica_expiry_date)

  const logs = mileageLogs ?? []
  const lastMileage = logs[0]?.mileage ?? null
  const recordMileageAction = recordCustomerMileage.bind(null, id)
  const updateDatesAction = updateVehicleDocDates.bind(null, id)

  return (
    <div>
      {/* Back */}
      <Link
        href="/portal"
        className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-6"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
        Mis vehículos
      </Link>

      <AdBanner placementSlug="client_portal_vehicle" />
      {/* Vehicle card */}
      <div className="rounded-2xl border border-gray-200 p-5 mb-5 bg-white">
        <div className="flex items-start gap-4">
          <div
            className="px-3 py-2 rounded-xl border-2 font-mono font-bold text-lg tracking-widest text-gray-900 bg-gray-50"
            style={{ borderColor: '#FF7316' }}
          >
            {vRow.plate?.toUpperCase() ?? '—'}
          </div>
          <div>
            <p className="font-bold text-gray-900 text-lg">
              {vRow.brand} {vRow.model}
            </p>
            <p className="text-sm text-gray-500">
              {vRow.year ? `${vRow.year}` : ''}
              {vRow.color ? ` · ${vRow.color}` : ''}
            </p>
          </div>
        </div>

      </div>

      {locked ? (
        <Link
          href="/portal/license"
          className="block rounded-2xl border border-amber-200 bg-amber-50 p-5 mb-5"
        >
          <p className="font-bold text-amber-900 text-base">🔒 Vehículo adicional sin licencia</p>
          <p className="text-sm text-amber-800 mt-1">
            Mientras esté bloqueado no verás su historial, vencimientos ni kilometraje, ni recibirás avisos de SOAT y tecnomecánica.
            Sus órdenes en el taller y las aprobaciones siguen funcionando con normalidad.
          </p>
          <p className="text-sm font-semibold text-amber-900 mt-3">Ver mi licencia →</p>
        </Link>
      ) : (
      <>
      {/* SOAT / Tecnomecánica, editable by the owner */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-5">
        <h2 className="font-bold text-gray-900 text-base">Vencimientos</h2>
        <p className="text-xs text-gray-500 mt-1 mb-4">
          Registra las fechas y te avisaremos por correo 15 días antes, 7 días antes y el día del vencimiento.
        </p>
        <form action={updateDatesAction} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { name: 'soat_expiry_date', label: 'SOAT', value: vRow.soat_expiry_date, alert: soatAlert },
              { name: 'tecnomecanica_expiry_date', label: 'Tecnomecánica', value: vRow.tecnomecanica_expiry_date, alert: tecnoAlert },
            ].map((doc) => (
              <label key={doc.name} className="block min-w-0">
                <span className="block text-sm text-gray-500 mb-1">{doc.label}</span>
                <input
                  key={doc.value ?? 'empty'}
                  name={doc.name}
                  type="date"
                  defaultValue={doc.value ?? ''}
                  className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-300 ${
                    doc.alert.level === 'expired' ? 'border-red-300 text-red-700' :
                    doc.alert.level === 'warning' ? 'border-orange-300 text-orange-700' : 'border-gray-300'
                  }`}
                />
              </label>
            ))}
          </div>
          <button
            type="submit"
            className="w-full sm:w-auto px-4 py-2 rounded-xl text-sm font-semibold text-white"
            style={{ backgroundColor: '#FF7316' }}
          >
            Guardar fechas
          </button>
        </form>
      </div>

      {/* Alert banners for expiring/expired docs */}
      {soatAlert.level === 'expired' && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 mb-3 flex items-center gap-3">
          <span className="text-lg">⚠️</span>
          <div>
            <p className="font-semibold text-red-800 text-sm">SOAT vencido</p>
            <p className="text-xs text-red-700">Venció hace {Math.abs(soatAlert.daysLeft)} día{Math.abs(soatAlert.daysLeft) !== 1 ? 's' : ''}. Renuévalo lo antes posible.</p>
          </div>
        </div>
      )}
      {soatAlert.level === 'warning' && (
        <div className="rounded-2xl bg-orange-50 border border-orange-200 px-4 py-3 mb-3 flex items-center gap-3">
          <span className="text-lg">⚠️</span>
          <div>
            <p className="font-semibold text-orange-800 text-sm">SOAT próximo a vencer</p>
            <p className="text-xs text-orange-700">Vence en {soatAlert.daysLeft} día{soatAlert.daysLeft !== 1 ? 's' : ''}.</p>
          </div>
        </div>
      )}
      {tecnoAlert.level === 'expired' && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 mb-3 flex items-center gap-3">
          <span className="text-lg">⚠️</span>
          <div>
            <p className="font-semibold text-red-800 text-sm">Tecnomecánica vencida</p>
            <p className="text-xs text-red-700">Venció hace {Math.abs(tecnoAlert.daysLeft)} día{Math.abs(tecnoAlert.daysLeft) !== 1 ? 's' : ''}.</p>
          </div>
        </div>
      )}
      {tecnoAlert.level === 'warning' && (
        <div className="rounded-2xl bg-orange-50 border border-orange-200 px-4 py-3 mb-3 flex items-center gap-3">
          <span className="text-lg">⚠️</span>
          <div>
            <p className="font-semibold text-orange-800 text-sm">Tecnomecánica próxima a vencer</p>
            <p className="text-xs text-orange-700">Vence en {tecnoAlert.daysLeft} día{tecnoAlert.daysLeft !== 1 ? 's' : ''}.</p>
          </div>
        </div>
      )}

      {/* Kilometraje */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-gray-900 text-base">Kilometraje</h2>
          {lastMileage !== null && (
            <span className="text-lg font-bold text-gray-900">
              {lastMileage.toLocaleString('es-CO')} km
            </span>
          )}
        </div>

        {/* Mileage update form */}
        <form action={recordMileageAction} className="flex gap-2 mb-4">
          <NumberInput
            name="mileage"
            min={lastMileage !== null ? lastMileage + 1 : 1}
            required
            placeholder={lastMileage !== null ? `Mayor a ${lastMileage.toLocaleString('es-CO')}` : 'ej. 15000'}
            className="flex-1 px-3 py-2 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-sm font-semibold text-white"
            style={{ backgroundColor: '#FF7316' }}
          >
            Actualizar
          </button>
        </form>

        {/* Last 5 entries */}
        {logs.length > 0 && (
          <div className="space-y-1.5">
            {logs.map((log: any, i: number) => (
              <div key={i} className="flex items-center justify-between text-sm">
                <span className="text-gray-500">
                  {new Date(log.recorded_at).toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' })}
                  <span className="ml-2 text-xs text-gray-400">
                    {log.source === 'customer' ? 'Cliente' : 'Taller'}
                  </span>
                </span>
                <span className="font-medium text-gray-800">{log.mileage.toLocaleString('es-CO')} km</span>
              </div>
            ))}
          </div>
        )}

        {logs.length === 0 && (
          <p className="text-sm text-gray-400 italic">Sin registros de kilometraje aún.</p>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-2 mb-5">
        <Link href={`/portal/history?vehicle=${id}`} className="flex-1 text-center py-2.5 rounded-xl border-2 border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:border-orange-300">
          🔎 Buscar en el historial
        </Link>
        <Link href={`/portal/history/new?vehicle=${id}`} className="flex-1 text-center py-2.5 rounded-xl text-sm font-semibold text-white" style={{ backgroundColor: '#FF7316' }}>
          + Registrar mantenimiento
        </Link>
      </div>
      </>
      )}

      {/* Work orders */}

      <h2 className="font-bold text-gray-900 text-lg mb-4">{locked ? 'Órdenes en curso' : 'Historial técnico'}</h2>

      {orders.length === 0 ? (
        <div className="rounded-2xl border border-gray-100 bg-gray-50 p-8 text-center">
          <p className="text-gray-500 text-sm">{locked ? 'No hay órdenes en curso para este vehículo.' : 'No hay órdenes de trabajo registradas aún.'}</p>
        </div>
      ) : (
        <div className="relative">
          {/* Timeline line */}
          <div className="absolute left-5 top-5 bottom-5 w-px bg-gray-200" />

          <div className="space-y-4">
            {orders.map((ot) => (
              <Link
                key={ot.id}
                href={`/portal/ot/${ot.id}`}
                className="flex gap-4 group"
              >
                {/* Timeline dot */}
                <div className="relative flex-shrink-0 mt-1">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold z-10 relative transition-transform group-hover:scale-110"
                    style={{ backgroundColor: '#FF7316' }}
                  >
                    OT
                  </div>
                </div>

                {/* Card */}
                <div className="flex-1 rounded-2xl border border-gray-200 bg-white p-4 group-hover:border-orange-300 group-hover:shadow-sm transition-all">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-gray-900">{formatOtNumber(ot.number)}</p>
                      {ot.technician && (
                        <p className="text-xs text-gray-500 mt-0.5">
                          Técnico: {ot.technician.first_name} {ot.technician.last_name ?? ''}
                        </p>
                      )}
                      <p className="text-xs text-gray-400 mt-0.5">
                        {new Date(ot.created_at).toLocaleDateString('es', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                    <span
                      className={`inline-block px-2 py-1 rounded-full text-xs font-medium flex-shrink-0 ${STATUS_COLOR[ot.status]}`}
                    >
                      {STATUS_LABEL[ot.status]}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <TransferSection vehicleId={id} pendingTransfer={pendingTransfer} />
    </div>
  )
}
