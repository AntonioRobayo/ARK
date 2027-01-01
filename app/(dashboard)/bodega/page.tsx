import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { LocalDate } from '@/components/local-date'
import Link from 'next/link'
import { dispatchReservation, dispatchPartRequest, rejectPartRequest } from './actions'

function formatBrandRef(brand?: string | null, reference?: string | null) {
  return [brand, reference && `Ref. ${reference}`].filter(Boolean).join(' · ')
}

export default async function BodegaPage() {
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

  const tenantId = profile.tenant_id

  const [{ data: reservations }, { data: partRequests }] = await Promise.all([
    // Active reservations from approved quotations
    adminClient
      .from('inventory_reservation')
      .select(`
        id, quantity_reserved, forced, created_at, notes,
        work_order:work_order_id(id, number, status,
          vehicle:vehicle_id(plate, brand, model),
          customer:customer_id(first_name, last_name)
        ),
        inventory_item:item_id(id, name, brand, sku, internal_code, unit_of_measure),
        quotation_item:quotation_item_id(description, brand, reference)
      `)
      .eq('tenant_id', tenantId)
      .eq('status', 'active')
      .order('created_at', { ascending: true }),

    // Pending ad-hoc part requests from mechanics
    adminClient
      .from('ot_part_request')
      .select(`
        id, quantity, item_name_free, brand, reference, notes, created_at,
        work_order:work_order_id(id, number, status,
          vehicle:vehicle_id(plate, brand, model),
          customer:customer_id(first_name, last_name)
        ),
        inventory_item:item_id(id, name, brand, sku, internal_code, unit_of_measure),
        requester:requested_by(first_name, last_name)
      `)
      .eq('tenant_id', tenantId)
      .eq('status', 'pending')
      .order('created_at', { ascending: true }),
  ])

  // Group by work order — merge reservations and part requests
  type Reservation = NonNullable<typeof reservations>[number]
  type PartReq = NonNullable<typeof partRequests>[number]

  const byOT = new Map<string, {
    ot: any
    reservations: Reservation[]
    partRequests: PartReq[]
  }>()

  for (const r of reservations ?? []) {
    const ot = Array.isArray(r.work_order) ? r.work_order[0] : r.work_order as any
    if (!ot?.id) continue
    if (!byOT.has(ot.id)) byOT.set(ot.id, { ot, reservations: [], partRequests: [] })
    byOT.get(ot.id)!.reservations.push(r)
  }

  for (const pr of partRequests ?? []) {
    const ot = Array.isArray(pr.work_order) ? pr.work_order[0] : pr.work_order as any
    if (!ot?.id) continue
    if (!byOT.has(ot.id)) byOT.set(ot.id, { ot, reservations: [], partRequests: [] })
    byOT.get(ot.id)!.partRequests.push(pr)
  }

  const groups = [...byOT.values()]
  const totalPending = (reservations?.length ?? 0) + (partRequests?.length ?? 0)

  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Despacho de Repuestos</h1>
        <p className="text-sm text-gray-400 mt-0.5">
          {totalPending
            ? `${totalPending} ítem${totalPending !== 1 ? 's' : ''} pendiente${totalPending !== 1 ? 's' : ''} de despacho`
            : 'Sin pendientes de despacho'}
        </p>
      </div>

      {groups.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-16 text-center text-gray-400">
          <p className="text-4xl mb-3">📦</p>
          <p className="font-medium">No hay repuestos pendientes de despacho</p>
          <p className="text-sm mt-1">Cuando se apruebe una cotización con repuestos, o un mecánico solicite uno, aparecerán aquí.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map(({ ot, reservations: resv, partRequests: reqs }) => {
            const vehicle = Array.isArray(ot.vehicle) ? ot.vehicle[0] : ot.vehicle
            const customer = Array.isArray(ot.customer) ? ot.customer[0] : ot.customer
            const totalItems = resv.length + reqs.length
            return (
              <div key={ot.id} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                {/* OT Header */}
                <div className="px-5 py-3 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Link
                      href={`/work-orders/${ot.id}`}
                      className="font-semibold text-gray-900 hover:text-orange-600 transition-colors"
                    >
                      OT #{ot.number}
                    </Link>
                    {vehicle && (
                      <span className="text-sm text-gray-500">
                        {vehicle.plate} · {[vehicle.brand, vehicle.model].filter(Boolean).join(' ')}
                      </span>
                    )}
                    {customer && (
                      <span className="text-sm text-gray-400">
                        — {customer.first_name} {customer.last_name}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-medium text-gray-400">
                    {totalItems} repuesto{totalItems !== 1 ? 's' : ''}
                  </span>
                </div>

                <div className="divide-y divide-gray-50">
                  {/* Reservations from quotation */}
                  {resv.map(r => {
                    const item = Array.isArray(r.inventory_item) ? r.inventory_item[0] : r.inventory_item as any
                    const quoted = Array.isArray(r.quotation_item) ? r.quotation_item[0] : r.quotation_item as any
                    const brandRef = formatBrandRef(quoted?.brand || item?.brand, quoted?.reference || item?.sku)
                    return (
                      <div key={r.id} className="px-5 py-3 flex items-center gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-gray-900 truncate">
                              {item?.name ?? 'Repuesto'}
                              {item?.internal_code && (
                                <span className="ml-2 text-xs text-gray-400 font-mono">{item.internal_code}</span>
                              )}
                            </p>
                            <span className="text-xs text-sky-600 bg-sky-50 px-1.5 py-0.5 rounded font-medium">
                              Cotización
                            </span>
                            {r.forced && (
                              <span className="text-xs text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded font-medium">
                                ⚠ Sin stock
                              </span>
                            )}
                          </div>
                          {brandRef && <p className="text-xs text-gray-600 mt-0.5 break-words">{brandRef}</p>}
                          <p className="text-xs text-gray-400 mt-0.5">
                            Cant: <span className="font-medium text-gray-700">{Number(r.quantity_reserved)} {item?.unit_of_measure ?? 'und'}</span>
                          </p>
                        </div>
                        <div className="text-xs text-gray-400">
                          <LocalDate date={r.created_at} options={{ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }} />
                        </div>
                        <form action={dispatchReservation}>
                          <input type="hidden" name="reservation_id" value={r.id} />
                          <button
                            type="submit"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-1.5 rounded-lg transition-colors"
                          >
                            Despachar
                          </button>
                        </form>
                      </div>
                    )
                  })}

                  {/* Ad-hoc part requests */}
                  {reqs.map(pr => {
                    const item = Array.isArray(pr.inventory_item) ? pr.inventory_item[0] : pr.inventory_item as any
                    const requester = Array.isArray(pr.requester) ? pr.requester[0] : pr.requester as any
                    const displayName = item?.name ?? pr.item_name_free ?? 'Repuesto no catalogado'
                    const requesterName = requester ? [requester.first_name, requester.last_name].filter(Boolean).join(' ') : null
                    const brandRef = formatBrandRef(pr.brand || item?.brand, pr.reference || item?.sku)
                    return (
                      <div key={pr.id} className="px-5 py-3 flex items-center gap-4 bg-orange-50/40">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-gray-900 truncate">
                              {displayName}
                              {item?.internal_code && (
                                <span className="ml-2 text-xs text-gray-400 font-mono">{item.internal_code}</span>
                              )}
                            </p>
                            <span className="text-xs text-orange-600 bg-orange-100 px-1.5 py-0.5 rounded font-medium">
                              Solicitud
                            </span>
                            {!item && (
                              <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                No catalogado
                              </span>
                            )}
                          </div>
                          {brandRef && <p className="text-xs text-gray-600 mt-0.5 break-words">{brandRef}</p>}
                          <p className="text-xs text-gray-400 mt-0.5">
                            Cant: <span className="font-medium text-gray-700">{Number(pr.quantity)} {item?.unit_of_measure ?? 'und'}</span>
                            {requesterName && <span className="ml-2">· Por: {requesterName}</span>}
                            {pr.notes && <span className="ml-2 italic">"{pr.notes}"</span>}
                          </p>
                        </div>
                        <div className="text-xs text-gray-400">
                          <LocalDate date={pr.created_at} options={{ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }} />
                        </div>
                        <div className="flex items-center gap-2">
                          {item && (
                            <form action={dispatchPartRequest}>
                              <input type="hidden" name="request_id" value={pr.id} />
                              <button
                                type="submit"
                                className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-1.5 rounded-lg transition-colors"
                              >
                                Despachar
                              </button>
                            </form>
                          )}
                          <form action={rejectPartRequest}>
                            <input type="hidden" name="request_id" value={pr.id} />
                            <button
                              type="submit"
                              className="border border-gray-200 hover:bg-gray-50 text-gray-500 text-sm font-medium px-3 py-1.5 rounded-lg transition-colors"
                            >
                              Rechazar
                            </button>
                          </form>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
