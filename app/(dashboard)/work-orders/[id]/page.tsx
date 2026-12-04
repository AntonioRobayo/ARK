import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { STATUS_LABEL, STATUS_COLOR, PRIORITY_LABEL, PRIORITY_COLOR, STATUS_TRANSITIONS } from '@/lib/work-order-utils'
import type { WorkOrderStatus } from '@/types/database'
import { changeStatus, notifyReception } from './actions'
import { OTGallery } from '@/components/work-orders/OTGallery'
import { FindingsSection } from '@/components/work-orders/FindingsSection'
import { CustomerPartsSection } from '@/components/work-orders/CustomerPartsSection'

function fmt(d: string | null | undefined) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })
}


export default async function WorkOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string; notified?: string; reception_notified?: string }>
}) {
  const { id } = await params
  const { error, notified, reception_notified } = await searchParams

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const admin = createAdminClient()

  const [{ data: ot }, { data: profile }] = await Promise.all([
    admin.from('work_order').select(`
      id, number, status, priority, reception_mileage, reception_notes,
      estimated_delivery_at, created_at, reception_notified_at, tenant_id,
      customer:customer_id(id, first_name, last_name, phone, email),
      vehicle:vehicle_id(id, plate, brand, model, year),
      technician:technician_id(id, first_name, last_name)
    `).eq('id', id).single(),
    admin.from('user_profile').select('tenant_id').eq('id', user.id).single(),
  ])

  if (!ot) notFound()
  if (ot.tenant_id !== profile?.tenant_id) notFound()

  const customer   = Array.isArray(ot.customer)   ? ot.customer[0]   : ot.customer as any
  const vehicle    = Array.isArray(ot.vehicle)     ? ot.vehicle[0]    : ot.vehicle as any
  const technician = Array.isArray(ot.technician)  ? ot.technician[0] : ot.technician as any

  const [{ data: findings }, { data: quotations }, { data: assignments }, { data: invoice }, { data: attachments }, { data: tenant }, { data: eventLog }, { data: statusLog }, { data: customerParts }, { data: custodyItems }] = await Promise.all([
    admin.from('work_order_finding').select('id, description, severity, status, notified_at, customer_responded_at').eq('work_order_id', id).order('created_at'),
    admin.from('quotation').select('id, number, status, total, quotation_item(description, quantity, unit_price, subtotal)').eq('work_order_id', id).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(3),
    admin.from('ot_assignment').select('id, area_name, technician:technician_id(first_name, last_name), status').eq('work_order_id', id),
    admin.from('invoice').select('id, total, paid_amount, status').eq('work_order_id', id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    admin.from('work_order_drive_attachment').select('id, section, drive_file_id, drive_thumb_url, original_name, mime_type, size_kb, created_at').eq('work_order_id', id).order('created_at'),
    admin.from('tenants').select('gdrive_enabled, gdrive_root_folder_id').eq('id', ot.tenant_id).single(),
    admin.from('work_order_event_log').select('id, event_type, description, performed_by, created_at').eq('work_order_id', id).order('created_at', { ascending: false }).limit(100),
    admin.from('work_order_status_log').select('id, from_status, to_status, changed_by, reason, created_at').eq('work_order_id', id).order('created_at', { ascending: false }).limit(50),
    admin.from('work_order_customer_part').select('id, description, quantity, condition, notes, created_at').eq('work_order_id', id).order('created_at', { ascending: true }),
    admin.from('custody_item').select('id, description, location').eq('work_order_id', id).order('created_at', { ascending: true }),
  ])

  // Resolve performer names for timeline
  const allPerformerIds = [...new Set([
    ...(eventLog ?? []).map((e: any) => e.performed_by),
    ...(statusLog ?? []).map((s: any) => s.changed_by),
  ].filter(Boolean))]
  const { data: performers } = allPerformerIds.length
    ? await admin.from('user_profile').select('id, first_name, last_name').in('id', allPerformerIds)
    : { data: [] }
  const nameMap: Record<string, string> = Object.fromEntries(
    (performers ?? []).map((p: any) => [p.id, [p.first_name, p.last_name].filter(Boolean).join(' ')])
  )

  // Merge and sort timeline entries newest-first
  type TimelineEntry = { ts: string; label: string; performer: string; kind: 'status' | 'event' }
  const timeline: TimelineEntry[] = [
    ...(statusLog ?? []).map((s: any): TimelineEntry => ({
      ts: s.created_at,
      label: `Estado: ${STATUS_LABEL[s.to_status as WorkOrderStatus] ?? s.to_status}${s.reason ? ` — ${s.reason}` : ''}`,
      performer: nameMap[s.changed_by] ?? '—',
      kind: 'status',
    })),
    ...(eventLog ?? []).map((e: any): TimelineEntry => ({
      ts: e.created_at,
      label: e.description,
      performer: nameMap[e.performed_by] ?? '—',
      kind: 'event',
    })),
  ].sort((a, b) => b.ts.localeCompare(a.ts))

  const status = ot.status as WorkOrderStatus
  const allowedTransitions = STATUS_TRANSITIONS[status] ?? []

  const statusClass  = STATUS_COLOR[status] ?? 'bg-gray-100 text-gray-600'
  const priorityClass = PRIORITY_COLOR[ot.priority] ?? 'bg-gray-100 text-gray-600'

const driveEnabled = !!(tenant as any)?.gdrive_enabled

  return (
    <div className="max-w-3xl space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-gray-400">
        <Link href="/work-orders" className="hover:text-gray-600">Órdenes de Trabajo</Link>
        <span>/</span>
        <span className="text-gray-700 font-medium">OT-{ot.number}</span>
      </div>

      {/* Alertas */}
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {decodeURIComponent(error)}
        </div>
      )}
      {notified === '1' && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-700">
          Hallazgos notificados al cliente por correo.
        </div>
      )}
      {reception_notified === '1' && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-700">
          Correo de recepción enviado al cliente.
        </div>
      )}

      {/* Header de la OT */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">OT-{ot.number}</h1>
            <p className="text-sm text-gray-500 mt-0.5">Creada {fmt(ot.created_at)}</p>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${statusClass}`}>
              {STATUS_LABEL[status]}
            </span>
            <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${priorityClass}`}>
              {PRIORITY_LABEL[ot.priority] ?? ot.priority}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs font-medium text-gray-500 mb-0.5">Cliente</p>
            <Link href={`/customers/${customer?.id}`} className="text-gray-900 hover:underline font-medium">
              {customer?.first_name} {customer?.last_name}
            </Link>
            {customer?.phone && <p className="text-gray-500 text-xs mt-0.5">{customer.phone}</p>}
          </div>
          <div>
            <p className="text-xs font-medium text-gray-500 mb-0.5">Vehículo</p>
            <Link href={`/vehicles/${vehicle?.id}`} className="text-gray-900 hover:underline font-medium">
              {vehicle?.plate}
            </Link>
            <p className="text-gray-500 text-xs mt-0.5">{[vehicle?.brand, vehicle?.model, vehicle?.year].filter(Boolean).join(' ')}</p>
          </div>
          <div>
            <p className="text-xs font-medium text-gray-500 mb-0.5">Técnico asignado</p>
            <p className="text-gray-900">{technician ? `${technician.first_name} ${technician.last_name ?? ''}` : '—'}</p>
          </div>
          <div>
            <p className="text-xs font-medium text-gray-500 mb-0.5">Entrega estimada</p>
            <p className="text-gray-900">{fmt(ot.estimated_delivery_at)}</p>
          </div>
          {ot.reception_mileage && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-0.5">Kilometraje recepción</p>
              <p className="text-gray-900">{Number(ot.reception_mileage).toLocaleString('es-CO')} km</p>
            </div>
          )}
          {ot.reception_notes && (
            <div className="col-span-2">
              <p className="text-xs font-medium text-gray-500 mb-0.5">Observaciones de recepción</p>
              <p className="text-gray-700 text-sm">{ot.reception_notes}</p>
            </div>
          )}
        </div>

        {/* Acciones de email */}
        <div className="mt-4 flex flex-wrap gap-2 pt-4 border-t border-gray-100">
          {!ot.reception_notified_at ? (
            <form action={notifyReception}>
              <input type="hidden" name="ot_id" value={id} />
              <button type="submit" className="text-xs px-3 py-1.5 border border-blue-300 text-blue-700 rounded-lg hover:bg-blue-50 transition-colors">
                Enviar correo de recepción al cliente
              </button>
            </form>
          ) : (
            <span className="text-xs text-gray-400">Correo de recepción enviado {fmt(ot.reception_notified_at)}</span>
          )}
        </div>
      </div>

      {/* Cambio de estado */}
      {allowedTransitions.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">Cambiar estado</h2>
          <div className="flex flex-wrap gap-2">
            {allowedTransitions.map(toStatus => (
              <form key={toStatus} action={changeStatus}>
                <input type="hidden" name="ot_id" value={id} />
                <input type="hidden" name="to_status" value={toStatus} />
                <button
                  type="submit"
                  className="text-xs px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 hover:border-gray-400 transition-colors"
                >
                  → {STATUS_LABEL[toStatus]}
                </button>
              </form>
            ))}
          </div>
        </div>
      )}

      {/* Diagnóstico / Hallazgos */}
      <FindingsSection
        otId={id}
        findings={findings ?? []}
        customerEmail={customer?.email}
        customerName={customer ? `${customer.first_name} ${customer.last_name}` : ''}
        otNumber={ot.number}
        vehiclePlate={vehicle?.plate ?? ''}
      />

      {/* Repuestos del cliente */}
      <CustomerPartsSection
        otId={id}
        tenantId={ot.tenant_id}
        vehicleId={vehicle?.id ?? ''}
        parts={(customerParts ?? []) as any[]}
        attachments={attachments ?? []}
        driveEnabled={driveEnabled}
      />

      {/* Objetos en custodia */}
      {(custodyItems ?? []).length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3">Objetos en custodia</p>
          <div className="space-y-2">
            {(custodyItems ?? []).map((c: any) => (
              <div key={c.id} className="flex items-center gap-2.5 p-2 rounded-lg bg-gray-50 border border-gray-100">
                <span className="text-base shrink-0">📦</span>
                <span className="text-sm text-gray-700 flex-1">{c.description}</span>
                {c.location && <span className="text-xs text-gray-400 shrink-0 bg-white border border-gray-200 px-1.5 py-0.5 rounded">{c.location}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cotización */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700">Cotización</h2>
          <Link href={`/work-orders/${id}/quotation`}
            className="text-xs px-3 py-1.5 bg-[#FF7316] text-white rounded-lg hover:bg-[#EA580C] transition-colors">
            {(quotations ?? []).length > 0 ? 'Ver / editar cotización' : 'Crear cotización'}
          </Link>
        </div>
        {(quotations ?? []).length === 0 ? (
          <p className="text-xs text-gray-400 italic">Sin cotizaciones.</p>
        ) : (
          <div className="space-y-4">
            {quotations!.map((q: any) => {
              const items: any[] = Array.isArray(q.quotation_item) ? q.quotation_item : []
              return (
                <div key={q.id}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-800 font-mono">{q.number ?? `COT-${q.id.slice(0, 6)}`}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        q.status === 'approved' ? 'bg-green-100 text-green-700' :
                        q.status === 'sent' ? 'bg-blue-100 text-blue-700' :
                        'bg-gray-100 text-gray-600'
                      }`}>
                        {q.status === 'approved' ? 'Aprobada' : q.status === 'sent' ? 'Enviada' : q.status === 'draft' ? 'Borrador' : q.status}
                      </span>
                    </div>
                    <span className="text-sm font-bold text-gray-900">
                      {q.total != null ? `$${Number(q.total).toLocaleString('es-CO')}` : '—'}
                    </span>
                  </div>
                  {items.length > 0 && (
                    <div className="space-y-1">
                      {items.map((item: any, idx: number) => (
                        <div key={idx} className="flex items-center justify-between text-xs text-gray-600 py-1 border-t border-gray-50 first:border-t-0">
                          <span className="flex-1 truncate pr-2">{item.description}</span>
                          <span className="shrink-0 text-gray-400">×{item.quantity}</span>
                          <span className="shrink-0 font-medium text-gray-700 ml-3">${(item.subtotal ?? 0).toLocaleString('es-CO')}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Ruta por taller */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700">Ruta por áreas / Técnicos</h2>
          <Link href={`/work-orders/${id}/quotation`}
            className="text-xs text-slate-600 hover:underline">
            Ver detalle →
          </Link>
        </div>
        {(assignments ?? []).length === 0 ? (
          <p className="text-xs text-gray-400 italic">Sin asignaciones de área.</p>
        ) : (
          <div className="space-y-2">
            {assignments!.map((a: any) => (
              <div key={a.id} className="flex items-center justify-between text-sm border border-gray-100 rounded-lg px-3 py-2">
                <span className="font-medium text-gray-800">{a.area_name}</span>
                <span className="text-gray-500 text-xs">
                  {a.technician ? `${a.technician.first_name} ${a.technician.last_name ?? ''}` : 'Sin técnico'}
                </span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${a.status === 'completed' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                  {a.status === 'completed' ? 'Completado' : a.status === 'in_progress' ? 'En progreso' : 'Pendiente'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fotos y archivos — Google Drive */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Fotos y archivos</h2>
        <OTGallery
          workOrderId={id}
          vehicleId={vehicle?.id ?? ''}
          attachments={attachments ?? []}
          driveEnabled={driveEnabled}
        />
      </div>

      {/* Bitácora / Timeline */}
      {timeline.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Bitácora</h2>
          <div className="relative pl-4">
            <div className="absolute left-0 top-0 bottom-0 w-px bg-gray-100" />
            <div className="space-y-3">
              {timeline.map((entry, i) => (
                <div key={i} className="relative">
                  <div className={`absolute -left-[17px] top-1 w-2 h-2 rounded-full border-2 border-white ${entry.kind === 'status' ? 'bg-slate-500' : 'bg-orange-400'}`} />
                  <p className="text-sm text-gray-800 leading-snug">{entry.label}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(entry.ts))}
                    {entry.performer !== '—' && <span className="ml-2">· {entry.performer}</span>}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Facturación / Pago */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700">Facturación y Pago</h2>
          <Link href={invoice ? `/billing/${invoice.id}` : `/billing/new?work_order_id=${id}`}
            className="text-xs px-3 py-1.5 bg-slate-700 text-white rounded-lg hover:bg-slate-800 transition-colors">
            {invoice ? 'Ver factura' : 'Crear factura / Registrar pago'}
          </Link>
        </div>
        {invoice ? (
          <div className="text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-gray-500">Total</span>
              <span className="font-semibold">${Number(invoice.total).toLocaleString('es-CO')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Pagado</span>
              <span className="font-semibold text-green-700">${Number(invoice.paid_amount ?? 0).toLocaleString('es-CO')}</span>
            </div>
            {Number(invoice.total) - Number(invoice.paid_amount ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-500">Saldo</span>
                <span className="font-semibold text-red-600">${(Number(invoice.total) - Number(invoice.paid_amount ?? 0)).toLocaleString('es-CO')}</span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-gray-400 italic">Sin factura creada.</p>
        )}
      </div>
    </div>
  )
}
