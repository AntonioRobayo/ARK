import Link from 'next/link'
import { getOwnedVehicles, getReceivedDates, isPreviousOwnerOrder } from './owned'
import { formatOtNumber } from '@/lib/work-order-utils'

interface Line {
  text: string
  detail: string
}

interface Entry {
  key: string
  vehicleId: string
  date: string
  title: string
  place: string
  mileage: number | null
  own: boolean
  href: string | null
  previousOwner: boolean
  lines: Line[]
}

// Accent- and case-insensitive, so "liquido" finds "Líquido"
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const formatDate = (value: string) =>
  new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString('es', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: value.length === 10 ? undefined : 'America/Bogota',
  })

const detail = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ')

export default async function HistorySearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; vehicle?: string }>
}) {
  const { q = '', vehicle = '' } = await searchParams
  const { user, admin, vehicles, customerIds, unlocked } = await getOwnedVehicles()
  const received = await getReceivedDates(admin, user.id)

  const selected = vehicles.some((v) => v.id === vehicle) ? vehicle : ''
  const selectedLocked = !!selected && !unlocked.has(selected)
  const lockedCount = vehicles.filter((v) => !unlocked.has(v.id)).length
  // Locked vehicles keep their data but stay out of the history until unlocked
  const ids = (selected ? [selected] : vehicles.map((v) => v.id)).filter((id) => unlocked.has(id))
  const entries: Entry[] = []

  if (ids.length > 0) {
    const [{ data: records }, { data: orders }] = await Promise.all([
      admin
        .from('vehicle_service_record')
        .select('id, vehicle_id, performed_at, title, shop_name, mileage, notes, created_by_user_id, vehicle_service_record_item(position, description, brand, reference, quantity)')
        .in('vehicle_id', ids)
        .eq('owner_user_id', user.id),
      admin
        .from('work_order')
        .select('id, number, vehicle_id, customer_id, tenant_id, created_at, closed_at, delivered_at, reception_mileage, reception_notes, quotation(status, quotation_item(description, brand, reference, quantity, authorization_status, customer_response)), work_order_finding(description, status), work_order_customer_part(description, quantity)')
        .in('vehicle_id', ids)
        .neq('status', 'cancelled'),
    ])

    const tenantIds = [...new Set((orders ?? []).map((o: any) => o.tenant_id as string))]
    const { data: tenants } = tenantIds.length
      ? await admin.from('tenants').select('id, name').in('id', tenantIds)
      : { data: [] }
    const shopNames = new Map((tenants ?? []).map((t: any) => [t.id, t.name as string]))

    for (const r of (records ?? []) as any[]) {
      // A record written by a previous owner is read-only and keeps their notes private
      const inherited = !!r.created_by_user_id && r.created_by_user_id !== user.id
      entries.push({
        key: r.id,
        previousOwner: inherited,
        vehicleId: r.vehicle_id,
        date: r.performed_at,
        title: r.title,
        place: r.shop_name ?? '',
        mileage: r.mileage,
        own: true,
        href: inherited ? null : `/portal/history/${r.id}`,
        lines: [
          ...[...(r.vehicle_service_record_item ?? [])]
            .sort((a: any, b: any) => a.position - b.position)
            .map((i: any) => ({
              text: i.description,
              detail: detail([i.brand, i.reference && `Ref. ${i.reference}`, i.quantity && `Cant. ${i.quantity}`]),
            })),
          ...(r.notes && !inherited ? [{ text: r.notes, detail: 'Nota' }] : []),
        ],
      })
    }

    for (const o of (orders ?? []) as any[]) {
      const authorized: Line[] = (o.quotation ?? [])
        .filter((qt: any) => qt.status === 'approved')
        .flatMap((qt: any) => qt.quotation_item ?? [])
        .filter((i: any) => i.authorization_status !== 'rejected' && i.customer_response !== 'rejected')
        .map((i: any) => ({ text: i.description, detail: detail(['Autorizado', i.brand, i.reference && `Ref. ${i.reference}`, i.quantity > 1 && `Cant. ${i.quantity}`]) }))

      const previous = isPreviousOwnerOrder(o, received.get(o.vehicle_id), customerIds)
      entries.push({
        key: o.id,
        previousOwner: previous,
        vehicleId: o.vehicle_id,
        date: o.delivered_at ?? o.closed_at ?? o.created_at,
        title: `Orden ${formatOtNumber(o.number)}`,
        place: shopNames.get(o.tenant_id) ?? '',
        mileage: o.reception_mileage,
        own: false,
        href: `/portal/ot/${o.id}`,
        lines: [
          ...authorized,
          ...(o.work_order_finding ?? [])
            .filter((f: any) => f.status === 'notified' || f.status === 'responded')
            .map((f: any) => ({ text: f.description, detail: 'Hallazgo' })),
          ...(o.work_order_customer_part ?? [])
            .map((p: any) => ({ text: p.description, detail: previous ? 'Repuesto entregado por el dueño anterior' : 'Repuesto que entregaste' })),
          ...(o.reception_notes && !previous ? [{ text: o.reception_notes, detail: 'Observación al ingreso' }] : []),
        ],
      })
    }
  }

  const terms = normalize(q).split(/\s+/).filter(Boolean)
  const matches = (value: string) => terms.every((t) => normalize(value).includes(t))
  const plates = new Map(vehicles.map((v) => [v.id, v.plate?.toUpperCase() ?? '']))

  const results = entries
    .flatMap((entry) => {
      if (terms.length === 0) return [entry]
      const lines = entry.lines.filter((l) => matches(`${l.text} ${l.detail}`))
      if (lines.length > 0) return [{ ...entry, lines }]
      return matches(`${entry.title} ${entry.place}`) ? [entry] : []
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))

  return (
    <div>
      <Link href="/portal" className="inline-block text-sm text-gray-500 hover:text-gray-700 mb-4">← Mis vehículos</Link>
      <h1 className="text-xl font-bold text-gray-900 mb-4">Mi historial</h1>

      <form action="/portal/history" className="space-y-2 mb-3">
        <div className="flex gap-2">
          <input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Buscar: refrigerante, frenos, Mobil…"
            className="flex-1 min-w-0 px-3 py-2.5 border border-gray-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300"
          />
          <button type="submit" className="px-4 rounded-xl text-sm font-semibold text-white" style={{ backgroundColor: '#FF7316' }}>
            Buscar
          </button>
        </div>
        {vehicles.length > 1 && (
          <select name="vehicle" defaultValue={selected} aria-label="Vehículo" className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white">
            <option value="">Todos mis vehículos</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>{unlocked.has(v.id) ? '' : '🔒 '}{v.plate?.toUpperCase()} · {v.brand} {v.model}</option>
            ))}
          </select>
        )}
      </form>

      {lockedCount > 0 && (
        <Link
          href="/portal/license"
          className="flex items-center gap-2 px-4 py-3 mb-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-800"
        >
          <span>🔒</span>
          <span className="flex-1">
            {selectedLocked
              ? 'Este vehículo tiene el historial bloqueado.'
              : `${lockedCount} ${lockedCount === 1 ? 'vehículo tiene' : 'vehículos tienen'} el historial bloqueado.`}
          </span>
          <span className="font-semibold">Ver licencia →</span>
        </Link>
      )}

      {vehicles.length > 0 && !selectedLocked && (
        <Link
          href={`/portal/history/new${selected ? `?vehicle=${selected}` : ''}`}
          className="block text-center py-2.5 mb-5 rounded-xl border-2 border-dashed border-gray-300 text-sm font-semibold text-gray-700 hover:border-orange-300"
        >
          + Registrar mantenimiento
        </Link>
      )}

      {terms.length > 0 && (
        <p className="text-sm text-gray-500 mb-3">
          {results.length} {results.length === 1 ? 'resultado' : 'resultados'} para “{q}”
        </p>
      )}

      {results.length === 0 ? (
        <div className="rounded-2xl border border-gray-100 bg-gray-50 p-8 text-center">
          <p className="text-sm text-gray-500">
            {terms.length > 0 ? 'No encontramos nada con esa búsqueda.' : 'Todavía no hay registros.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {results.map((entry) => {
            const card = (
              <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{entry.title}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {detail([
                      formatDate(entry.date),
                      plates.get(entry.vehicleId),
                      entry.place,
                      entry.mileage != null && `${entry.mileage.toLocaleString('es-CO')} km`,
                    ])}
                  </p>
                </div>
                <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full ${entry.own ? 'bg-blue-50 text-blue-700' : 'bg-orange-50 text-orange-700'}`}>
                  {!entry.own ? 'Taller' : entry.previousOwner ? 'Dueño anterior' : 'Tú'}
                </span>
              </div>
              {entry.lines.length > 0 && (
                <ul className="mt-3 pt-3 border-t border-gray-100 space-y-1.5">
                  {entry.lines.map((line, i) => (
                    <li key={i} className="text-sm text-gray-700 break-words">
                      {line.text}
                      {line.detail && <span className="block text-xs text-gray-400">{line.detail}</span>}
                    </li>
                  ))}
                </ul>
              )}
              </>
            )
            const box = 'block rounded-2xl border border-gray-200 bg-white p-4'
            return entry.href
              ? <Link key={entry.key} href={entry.href} className={`${box} hover:border-orange-300 transition-all`}>{card}</Link>
              : <div key={entry.key} className={box}>{card}</div>
          })}
        </div>
      )}
    </div>
  )
}
