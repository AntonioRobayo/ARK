import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import {
  STATUS_LABEL, STATUS_COLOR, PRIORITY_LABEL, PRIORITY_COLOR, STATUS_TRANSITIONS,
} from '@/lib/work-order-utils'
import type { WorkOrderStatus } from '@/types/database'
import { LocalDate, LocalDateOnly } from '@/components/local-date'
import { getTranslations } from 'next-intl/server'
import { StatusTransitionButtons } from '@/components/work-orders/StatusTransitionButtons'
import { notifyReception } from './actions'
import { TimeTracker } from '@/components/work-orders/TimeTracker'
import { OTGallery } from '@/components/work-orders/OTGallery'
import { FindingsSection } from '@/components/work-orders/FindingsSection'
import { CustomerPartsSection } from '@/components/work-orders/CustomerPartsSection'
import { AutoRefreshOnce } from '@/components/work-orders/AutoRefreshOnce'
import { Collapsible } from '@/components/ui/Collapsible'
import { AssignmentsSection } from './AssignmentsSection'
import { OTRouteSection } from './OTRouteSection'
import { PartRequestSection } from './PartRequestSection'

export default async function WorkOrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string; notified?: string; reception_notified?: string; new?: string }>
}) {
  const { id } = await params
  const { notified, reception_notified, error: pageError, new: isNew } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()

  const [
    { data: ot },
    { data: statusLog },
    { data: quotations },
    { data: invoices },
    { data: timeEntries },
    { data: driveAttachments },
    { data: findings },
    { data: auditLog },
    { data: customerParts },
    { data: custodyItems },
    { data: myProfile },
  ] = await Promise.all([
    adminClient
      .from('work_order')
      .select(`
        *,
        customer:customer_id(id, first_name, last_name, phone, email),
        vehicle:vehicle_id(id, plate, brand, model, year, engine_cc, color, current_mileage),
        technician:technician_id(id, first_name, last_name),
        branch:branch_id(name)
      `)
      .eq('id', id)
      .single(),
    adminClient
      .from('work_order_status_log')
      .select('id, from_status, to_status, reason, created_at')
      .eq('work_order_id', id)
      .order('created_at', { ascending: false }),
    adminClient
      .from('quotation')
      .select(`
        id, number, status, total, subtotal, tax_amount, discount_amount,
        quotation_item(id, description, quantity, unit_price, subtotal, item_type, tax_rate_snapshot, discount_pct)
      `)
      .eq('work_order_id', id)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false }),
    adminClient
      .from('invoice')
      .select('id, number, status, total, paid_amount')
      .eq('work_order_id', id)
      .order('created_at', { ascending: false }),
    adminClient
      .from('work_order_time_log')
      .select('id, technician_id, started_at, ended_at, minutes, notes')
      .eq('work_order_id', id)
      .order('started_at', { ascending: false }),
    adminClient
      .from('work_order_drive_attachment')
      .select('id, section, drive_file_id, drive_thumb_url, original_name, mime_type, size_kb, created_at')
      .eq('work_order_id', id)
      .order('created_at', { ascending: true }),
    adminClient
      .from('work_order_finding')
      .select('id, description, severity, status, notified_at, customer_responded_at')
      .eq('work_order_id', id)
      .order('created_at', { ascending: true }),
    adminClient
      .from('tenant_audit_log')
      .select('id, event, created_at, details')
      .or('event.like.finding.%,event.like.customer_part.%,event.like.custody_item.%')
      .filter('details->>work_order_id', 'eq', id)
      .order('created_at', { ascending: false }),
    adminClient
      .from('work_order_customer_part')
      .select('id, description, quantity, condition, notes, created_at')
      .eq('work_order_id', id)
      .order('created_at', { ascending: true }),
    adminClient
      .from('custody_item')
      .select('id, description, location')
      .eq('work_order_id', id)
      .order('created_at', { ascending: true }),
    adminClient.from('user_profile').select('tenant_id, role').eq('id', user.id).single(),
  ])

  if (!ot) notFound()

  // Drive + assignments — all independent of each other, run in parallel
  const tenantId = myProfile?.tenant_id
  const [
    { data: tenantDrive },
    { data: otAssignments },
    { data: workshopAreas },
    { data: workshopTechs },
    { data: otAreaRoute },
    { data: otPartRequests },
    { data: inventoryItemsForRequest },
  ] = await Promise.all([
    tenantId
      ? adminClient.from('tenants').select('gdrive_enabled').eq('id', tenantId).single()
      : Promise.resolve({ data: null }),
    adminClient
      .from('ot_assignment')
      .select('id, status, started_at, finished_at, notes, ot_area_route_id, area:area_id(id, name, color), technician:technician_id(id, first_name, last_name)')
      .eq('work_order_id', id)
      .order('created_at', { ascending: true }),
    tenantId
      ? adminClient.from('workshop_area').select('id, name, color').eq('tenant_id', tenantId).eq('is_active', true).order('sort_order')
      : Promise.resolve({ data: [] }),
    tenantId
      ? adminClient.from('user_profile').select('id, first_name, last_name, role').eq('tenant_id', tenantId).in('role', ['mechanic','shop_manager','owner','admin']).order('first_name')
      : Promise.resolve({ data: [] }),
    adminClient
      .from('ot_area_route')
      .select('id, area_id, order, status, started_at, finished_at, notes, area:area_id(id, name, color)')
      .eq('work_order_id', id)
      .order('order', { ascending: true }),
    adminClient
      .from('ot_part_request')
      .select('id, quantity, item_name_free, status, notes, created_at, inventory_item:item_id(id, name, internal_code, unit_of_measure), requester:requested_by(first_name, last_name)')
      .eq('work_order_id', id)
      .neq('status', 'rejected')
      .order('created_at', { ascending: false }),
    tenantId
      ? adminClient.from('inventory_item').select('id, name, internal_code, unit_of_measure').eq('tenant_id', tenantId).eq('is_active', true).is('deleted_at', null).order('name').limit(200)
      : Promise.resolve({ data: [] }),
  ])

  // Sesiones de trabajo: totales cerrados + sesiones activas ahora
  const assignmentIds = (otAssignments ?? []).map((a: any) => a.id)
  const [{ data: workSessionTotals }, { data: activeSessions }] = await Promise.all([
    assignmentIds.length > 0
      ? adminClient
          .from('ot_work_session')
          .select('ot_assignment_id, duration_minutes')
          .in('ot_assignment_id', assignmentIds)
          .not('ended_at', 'is', null)
      : Promise.resolve({ data: [] }),
    assignmentIds.length > 0
      ? adminClient
          .from('ot_work_session')
          .select('ot_assignment_id')
          .in('ot_assignment_id', assignmentIds)
          .is('ended_at', null)
      : Promise.resolve({ data: [] }),
  ])

  const totalMinutesByAssignment: Record<string, number> = {}
  for (const s of workSessionTotals ?? []) {
    totalMinutesByAssignment[s.ot_assignment_id] = (totalMinutesByAssignment[s.ot_assignment_id] ?? 0) + (s.duration_minutes ?? 0)
  }

  const activeSessionAssignmentIds = new Set((activeSessions ?? []).map((s: any) => s.ot_assignment_id))

  const driveEnabled = tenantDrive?.gdrive_enabled ?? false

  const canEditAssignments = ['owner','admin','shop_manager','technical_lead','receptionist'].includes(myProfile?.role ?? '')

  const t = await getTranslations('workOrders')
  const transitions = STATUS_TRANSITIONS[ot.status as WorkOrderStatus] ?? []
  const allQuotations = quotations ?? []
  const mostRecentApproved = allQuotations.find(q => q.status === 'approved') ?? null
  const draftOrSentQuotation = allQuotations.find(q => ['draft', 'sent'].includes(q.status)) ?? null
  const activeQuotation = mostRecentApproved ?? draftOrSentQuotation ?? allQuotations[0] ?? null

  const AUDIT_EVENT_LABEL: Record<string, string> = {
    'finding.added':                 'Hallazgo registrado',
    'finding.notified':              'Hallazgos notificados al cliente',
    'finding.customer_approved':     'Cliente solicitó cotizar',
    'finding.customer_noted':        'Cliente registró como nota',
    'customer_part.added':           'Repuesto del cliente registrado',
    'custody_item.added':            'Objeto en custodia registrado',
    'quotation.customer_responded':  'Cliente respondió la cotización',
  }

  const mergedTimeline = [
    ...(statusLog ?? []).map((e: any) => ({ ...e, _type: 'status' as const })),
    ...(auditLog ?? []).map((e: any) => ({ ...e, _type: 'audit' as const })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  const totalMinutes = (timeEntries ?? []).reduce((s, e) => s + (e.minutes ?? 0), 0)
  const totalServices = allQuotations.reduce((s: number, q: any) => s + (q.total ?? 0), 0)
  const activeInvoice = (invoices ?? [])[0] ?? null

  return (
    <div className="max-w-5xl">
      {isNew === '1' && (
        <>
          <AutoRefreshOnce delayMs={5000} />
          <div className="mb-4 p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700 flex items-center gap-2">
            <svg className="w-4 h-4 shrink-0 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 100 16v-4l-3 3 3 3v-4a8 8 0 01-8-8z"/>
            </svg>
            Las fotos se están procesando en segundo plano. La página se actualizará automáticamente.
          </div>
        </>
      )}
      {reception_notified === '1' && (
        <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-700">
          ✅ Correo de ingreso enviado al cliente. Ahora puede agregar fotos desde la sección de Drive.
        </div>
      )}
      {notified === '1' && (
        <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-700">
          ✅ Email enviado al cliente con los hallazgos. Cuando responda, el estado se actualizará aquí automáticamente.
        </div>
      )}
      {pageError && (
        <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-700">
          {pageError === 'no_customer_email' && 'El cliente no tiene correo registrado.'}
          {pageError === 'no_pending_findings' && 'No hay hallazgos pendientes de notificación.'}
          {!['no_customer_email', 'no_pending_findings'].includes(pageError) && decodeURIComponent(pageError)}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center gap-4 mb-4">
        <Link href="/work-orders" className="text-gray-400 hover:text-gray-600 text-sm shrink-0">{t('detail.backToOTs')}</Link>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900 font-mono whitespace-nowrap">{ot.number}</h1>
            <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${STATUS_COLOR[ot.status as WorkOrderStatus]}`}>
              {STATUS_LABEL[ot.status as WorkOrderStatus]}
            </span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${PRIORITY_COLOR[ot.priority ?? 'normal']}`}>
              {PRIORITY_LABEL[ot.priority ?? 'normal']}
            </span>
          </div>
          <p className="text-sm text-gray-400 mt-0.5">
            {ot.branch?.name} · Creada <LocalDateOnly date={ot.created_at} options={{ day:'2-digit', month:'long', year:'numeric' }} />
          </p>
        </div>
      </div>

      {/* Acciones de estado — bloque contextual */}
      <StatusTransitionButtons otId={ot.id} currentStatus={ot.status as WorkOrderStatus} transitions={transitions} />

      {/* Banner de próximo paso — guía contextual según estado */}
      {(() => {
        const nextStepConfig: Partial<Record<WorkOrderStatus, { icon: string; text: string; color: string }>> = {
          received:              { icon: '🔍', text: 'Registrar hallazgos del vehículo en la sección de Diagnóstico', color: 'bg-blue-50 border-blue-200 text-blue-800' },
          in_diagnosis:          { icon: '📋', text: 'Preparar cotización de servicios con los hallazgos registrados', color: 'bg-blue-50 border-blue-200 text-blue-800' },
          quotation_sent:        { icon: '⏳', text: 'Esperando aprobación del cliente — puedes hacer seguimiento por teléfono', color: 'bg-amber-50 border-amber-200 text-amber-700' },
          awaiting_authorization:{ icon: '⏳', text: 'Esperando autorización del cliente para iniciar los trabajos', color: 'bg-amber-50 border-amber-200 text-amber-700' },
          authorized:            { icon: '🗺️', text: 'Definir ruta por áreas y asignar técnicos en la sección Ruta del taller', color: 'bg-orange-50 border-orange-200 text-orange-700' },
          in_execution:          { icon: '🔧', text: 'Vehículo en ejecución — revisar avance en el Tablero del taller', color: 'bg-emerald-50 border-emerald-200 text-emerald-700' },
          blocked_parts:         { icon: '📦', text: 'Bloqueado por repuestos — revisar y despachar en Bodega para continuar', color: 'bg-red-50 border-red-200 text-red-700' },
          blocked_technician:    { icon: '👷', text: 'Bloqueado por disponibilidad de técnico — asignar uno disponible para continuar', color: 'bg-red-50 border-red-200 text-red-700' },
          blocked_customer:      { icon: '📞', text: 'Bloqueado — se requiere decisión o información del cliente para continuar', color: 'bg-red-50 border-red-200 text-red-700' },
          quality_control:       { icon: '✅', text: 'Revisar calidad del trabajo antes de entregar el vehículo al cliente', color: 'bg-purple-50 border-purple-200 text-purple-700' },
          ready_for_delivery:    { icon: '🚗', text: 'Listo para facturar y coordinar entrega con el cliente', color: 'bg-emerald-50 border-emerald-200 text-emerald-700' },
        }
        const cfg = nextStepConfig[ot.status as WorkOrderStatus]
        if (!cfg) return null
        return (
          <div className={`flex items-start gap-3 px-4 py-3 rounded-xl border text-sm mb-1 ${cfg.color}`}>
            <span className="text-base shrink-0 mt-0.5">{cfg.icon}</span>
            <div>
              <span className="font-semibold">Próximo paso: </span>
              {cfg.text}
            </div>
          </div>
        )
      })()}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Columna izquierda (2/3) */}
        <div className="md:col-span-2 space-y-5">

          {/* Info vehículo + cliente */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3">Vehículo</p>
              <p className="font-mono font-bold text-xl text-gray-900">{ot.vehicle?.plate ?? '—'}</p>
              <p className="font-medium text-gray-700 mt-0.5">{ot.vehicle?.brand} {ot.vehicle?.model} {ot.vehicle?.year}</p>
              <div className="mt-3 text-xs text-gray-400 space-y-1">
                {ot.vehicle?.engine_cc && <p>Motor: {ot.vehicle.engine_cc}cc</p>}
                {ot.vehicle?.color && <p>Color: {ot.vehicle.color}</p>}
                {ot.reception_mileage && <p>Km recepción: {ot.reception_mileage.toLocaleString()}</p>}
              </div>
              <Link href={`/vehicles/${ot.vehicle?.id}`} className="text-xs text-slate-500 hover:underline mt-2 inline-block">
                {t('detail.viewHistory')}
              </Link>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3">Cliente</p>
              <p className="font-semibold text-gray-900">{ot.customer?.first_name} {ot.customer?.last_name}</p>
              {ot.customer?.phone && <p className="text-sm text-gray-500 mt-0.5">{ot.customer.phone}</p>}
              {ot.customer?.email && <p className="text-xs text-gray-400">{ot.customer.email}</p>}
              <Link href={`/customers/${ot.customer?.id}`} className="text-xs text-slate-500 hover:underline mt-2 inline-block">
                {t('detail.viewProfile')}
              </Link>
            </div>
          </div>

          {/* Recepción — colapsable */}
          <Collapsible title={t('detail.reception')}>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm pt-1">
              <div>
                <p className="text-gray-400 text-xs">{t('detail.fuel')}</p>
                <p className="font-medium text-gray-700 mt-1">{ot.fuel_level ?? '—'}</p>
              </div>
              <div>
                <p className="text-gray-400 text-xs">{t('detail.technician')}</p>
                <p className="font-medium text-gray-700 mt-1">
                  {ot.technician ? `${ot.technician.first_name} ${ot.technician.last_name ?? ''}` : t('unassigned')}
                </p>
              </div>
            </div>
            {ot.reception_notes && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <p className="text-xs text-gray-400">{t('detail.observations')}</p>
                <p className="text-sm text-gray-700 mt-0.5">{ot.reception_notes}</p>
              </div>
            )}
            {ot.estimated_delivery_at && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <p className="text-xs text-gray-400">{t('detail.estimatedDelivery')}</p>
                <p className="text-sm font-medium text-gray-700 mt-0.5">
                  <LocalDate date={ot.estimated_delivery_at} options={{ day:'2-digit', month:'long', hour:'2-digit', minute:'2-digit' }} />
                </p>
              </div>
            )}
            <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-3">
              {(ot as any).reception_notified_at ? (
                <p className="text-xs text-emerald-600 font-medium">
                  ✅ Cliente notificado · <LocalDate date={(ot as any).reception_notified_at} options={{ day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }} />
                </p>
              ) : ot.customer?.email ? (
                <form action={notifyReception}>
                  <input type="hidden" name="ot_id" value={ot.id} />
                  <button
                    type="submit"
                    className="text-xs px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-medium transition-colors"
                  >
                    Notificar ingreso al cliente →
                  </button>
                </form>
              ) : (
                <p className="text-xs text-gray-400">Sin email — no se puede notificar</p>
              )}
            </div>
          </Collapsible>

          {/* Hallazgos de diagnóstico */}
          <FindingsSection
            otId={id}
            findings={findings ?? []}
            customerEmail={ot.customer?.email}
            customerName={`${ot.customer?.first_name ?? ''} ${ot.customer?.last_name ?? ''}`.trim()}
            otNumber={ot.number}
            vehiclePlate={ot.vehicle?.plate ?? ''}
          />

          {/* Cotización / Servicios */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">{t('detail.quotation')}</p>
              <div className="flex items-center gap-2">
                {draftOrSentQuotation && mostRecentApproved && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 text-purple-600 font-medium">
                    Suplemento en borrador
                  </span>
                )}
                <Link
                  href={`/work-orders/${id}/quotation`}
                  className="text-xs text-slate-600 hover:text-slate-800 font-medium border border-slate-200 px-2.5 py-1 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  {activeQuotation ? t('detail.manageQuotation') : t('detail.createQuotation')}
                </Link>
              </div>
            </div>

            {allQuotations.length === 0 ? (
              <p className="text-sm text-gray-400 py-4 text-center">{t('detail.noServices')}</p>
            ) : (
              <div className="space-y-3">
                {allQuotations.map((q: any, idx: number) => {
                  const qItems = q.quotation_item ?? []
                  const isSuplement = idx > 0
                  return (
                    <div key={q.id}>
                      {/* Quotation header row */}
                      <div className="flex items-center gap-2 mb-1.5">
                        {isSuplement && (
                          <span className="text-xs font-medium text-purple-600 bg-purple-50 px-1.5 py-0.5 rounded">Suplemento</span>
                        )}
                        <span className="text-xs text-gray-500 font-medium">{q.number}</span>
                        <span className={`text-xs font-medium ${
                          q.status === 'approved' ? 'text-emerald-600' :
                          q.status === 'draft' ? 'text-amber-600' : 'text-gray-500'
                        }`}>
                          · {q.status === 'approved' ? t('detail.approved') :
                             q.status === 'draft' ? t('detail.draft') :
                             q.status === 'sent' ? t('detail.sent') : q.status}
                        </span>
                      </div>
                      {qItems.length === 0 ? (
                        <p className="text-xs text-gray-400 py-2 pl-1">{t('detail.noServices')}</p>
                      ) : (
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-xs text-gray-400 border-b border-gray-100">
                              <th className="text-left pb-1.5 font-medium">Descripción</th>
                              <th className="text-left pb-1.5 font-medium">Tipo</th>
                              <th className="text-right pb-1.5 font-medium">Cant.</th>
                              <th className="text-right pb-1.5 font-medium">P. Unit.</th>
                              <th className="text-right pb-1.5 font-medium">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {qItems.map((item: any) => (
                              <tr key={item.id} className="border-b border-gray-50">
                                <td className="py-2 text-gray-700">{item.description}</td>
                                <td className="py-2">
                                  <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                                    item.item_type === 'service' ? 'bg-blue-50 text-blue-600' : 'bg-orange-50 text-orange-600'
                                  }`}>
                                    {item.item_type === 'service' ? t('detail.itemType.service') : t('detail.itemType.part')}
                                  </span>
                                </td>
                                <td className="py-2 text-right text-gray-500">{item.quantity}</td>
                                <td className="py-2 text-right text-gray-500">${(item.unit_price ?? 0).toLocaleString('es-CO')}</td>
                                <td className="py-2 text-right font-medium text-gray-800">${(item.subtotal ?? 0).toLocaleString('es-CO')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      <div className="text-right text-xs text-gray-500 pt-1">
                        ${(q.total ?? 0).toLocaleString('es-CO')}
                      </div>
                    </div>
                  )
                })}
                {allQuotations.length > 1 && (
                  <div className="flex justify-end pt-2 border-t border-gray-100">
                    <span className="text-sm font-bold text-gray-900">
                      {t('detail.total', { amount: totalServices.toLocaleString('es-CO') })}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Factura */}
          {activeInvoice && (
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">{t('detail.invoice')}</p>
                <Link href={`/billing/${activeInvoice.id}`} className="text-xs text-slate-600 hover:underline font-medium">
                  {t('detail.viewInvoice')}
                </Link>
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-mono font-bold text-gray-800">{activeInvoice.number}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    activeInvoice.status === 'paid' ? 'bg-emerald-50 text-emerald-600' :
                    activeInvoice.status === 'partially_paid' ? 'bg-amber-50 text-amber-600' :
                    'bg-gray-50 text-gray-500'
                  }`}>
                    {activeInvoice.status === 'paid' ? t('detail.paid') :
                     activeInvoice.status === 'partially_paid' ? t('detail.partiallyPaid') :
                     activeInvoice.status === 'issued' ? t('detail.issued') : activeInvoice.status}
                  </span>
                </div>
                <div className="text-right">
                  <p className="font-bold text-gray-800">${(activeInvoice.total ?? 0).toLocaleString('es-CO')}</p>
                  {activeInvoice.paid_amount > 0 && (
                    <p className="text-xs text-gray-400">{t('detail.paidAmount', { amount: activeInvoice.paid_amount.toLocaleString('es-CO') })}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Crear factura si hay cotización aprobada y no hay factura */}
          {activeQuotation?.status === 'approved' && !activeInvoice && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-emerald-800">{t('detail.quoteApproved')}</p>
                <p className="text-xs text-emerald-600 mt-0.5">{t('detail.canCreateInvoice')}</p>
              </div>
              <Link
                href={`/billing/new?work_order_id=${id}`}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
              >
                {t('detail.createInvoice')}
              </Link>
            </div>
          )}
        </div>

        {/* Columna derecha (1/3) — Timeline + acciones */}
        <div className="space-y-5">

          {/* Acciones rápidas de la OT */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3">{t('detail.actions')}</p>
            <div className="space-y-2">
              <Link href={`/work-orders/${id}/quotation`}
                className="flex items-center gap-2 text-sm text-gray-700 hover:text-slate-800 p-2 rounded-lg hover:bg-gray-50 transition-colors">
                <span>📋</span> {activeQuotation ? t('detail.editQuotation') : 'Crear cotización'}
              </Link>
              {ot.status === 'in_execution' && (
                <Link href={`/work-orders/${id}/parts`}
                  className="flex items-center gap-2 text-sm text-gray-700 hover:text-slate-800 p-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <span>🔧</span> Repuestos utilizados
                </Link>
              )}
              {activeQuotation?.status === 'approved' && !activeInvoice && (
                <Link href={`/billing/new?work_order_id=${id}`}
                  className="flex items-center gap-2 text-sm text-gray-700 hover:text-slate-800 p-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <span>🧾</span> {t('detail.generateInvoice')}
                </Link>
              )}
              {activeInvoice && activeInvoice.status !== 'paid' && (
                <Link href={`/billing/${activeInvoice.id}`}
                  className="flex items-center gap-2 text-sm text-gray-700 hover:text-slate-800 p-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <span>💳</span> {t('detail.registerPayment')}
                </Link>
              )}
              <Link href={`/appointments/new?customer_id=${ot.customer_id}&vehicle_id=${ot.vehicle_id}`}
                className="flex items-center gap-2 text-sm text-gray-700 hover:text-slate-800 p-2 rounded-lg hover:bg-gray-50 transition-colors">
                <span>📅</span> {t('detail.scheduleAppointment')}
              </Link>
            </div>
          </div>

          {/* Ruta de áreas */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">Ruta del taller</p>
              {(workshopAreas ?? []).length > 0 && (
                <a href="/taller" className="text-xs text-slate-500 hover:underline">Ver tablero →</a>
              )}
            </div>
            <p className="text-xs text-gray-400 mb-3">Secuencia de áreas por las que pasa el vehículo. Asigna técnicos por fase.</p>
            <OTRouteSection
              workOrderId={id}
              route={(otAreaRoute ?? []).map((r: any) => ({
                ...r,
                area: Array.isArray(r.area) ? r.area[0] ?? null : r.area,
              }))}
              availableAreas={workshopAreas ?? []}
              availableTechnicians={workshopTechs ?? []}
              assignments={(otAssignments ?? []).map((a: any) => ({
                ...a,
                technician:          Array.isArray(a.technician) ? a.technician[0] : a.technician,
                total_minutes:       totalMinutesByAssignment[a.id] ?? 0,
                has_active_session:  activeSessionAssignmentIds.has(a.id),
              }))}
              canEdit={canEditAssignments}
            />
          </div>

          {/* Equipo — asignaciones generales (sin ruta) */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">Equipo general</p>
            <p className="text-xs text-gray-400 mb-3">Técnicos asignados a la OT completa, sin vínculo a una fase específica.</p>
            <AssignmentsSection
              workOrderId={id}
              assignments={(otAssignments ?? []).map((a: any) => ({
                ...a,
                area: Array.isArray(a.area) ? a.area[0] ?? null : a.area,
                technician: Array.isArray(a.technician) ? a.technician[0] : a.technician,
              }))}
              availableTechnicians={workshopTechs ?? []}
              areas={workshopAreas ?? []}
              canEdit={canEditAssignments}
            />
          </div>

          {/* Solicitudes de repuesto (mecánico → bodega) */}
          <PartRequestSection
            workOrderId={id}
            pendingRequests={(otPartRequests ?? []).map((pr: any) => ({
              id: pr.id,
              quantity: Number(pr.quantity),
              item_name_free: pr.item_name_free,
              status: pr.status,
              notes: pr.notes,
              created_at: pr.created_at,
              inventory_item: Array.isArray(pr.inventory_item) ? pr.inventory_item[0] ?? null : pr.inventory_item,
              requester_name: (() => { const r = Array.isArray(pr.requester) ? pr.requester[0] : pr.requester as any; return r ? [r.first_name, r.last_name].filter(Boolean).join(' ') || null : null })(),
            }))}
            inventoryItems={(inventoryItemsForRequest ?? []).map((i: any) => ({
              id: i.id, name: i.name, internal_code: i.internal_code, unit_of_measure: i.unit_of_measure,
            }))}
            assignments={(otAssignments ?? []).map((a: any) => ({
              id: a.id,
              area_name: (Array.isArray(a.area) ? a.area[0] : a.area as any)?.name ?? null,
            }))}
            currentRole={myProfile?.role ?? ''}
          />

          {/* Repuestos del cliente + Objetos en custodia */}
          {((customerParts ?? []).length > 0 || (custodyItems ?? []).length > 0) && (
            <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
              {(customerParts ?? []).length > 0 && (
                <div>
                  <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">
                    Repuestos del cliente
                    <span className="ml-1.5 text-gray-300 font-normal normal-case">{customerParts!.length} pieza{customerParts!.length !== 1 ? 's' : ''}</span>
                  </p>
                  <div className="space-y-1">
                    {(customerParts ?? []).map((p: any) => (
                      <div key={p.id} className="flex items-center gap-2">
                        <span className={`text-xs font-medium px-1.5 py-0.5 rounded border shrink-0 ${
                          p.condition === 'new'     ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                          p.condition === 'used'    ? 'bg-amber-50 text-amber-700 border-amber-200' :
                          'bg-red-50 text-red-700 border-red-200'
                        }`}>
                          {p.condition === 'new' ? 'Nuevo' : p.condition === 'used' ? 'Usado' : 'Dañado'}
                        </span>
                        <span className="text-sm text-gray-700 flex-1 truncate">{p.description}</span>
                        {p.quantity > 1 && <span className="text-xs text-gray-400 shrink-0">× {p.quantity}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {(custodyItems ?? []).length > 0 && (
                <div>
                  <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-2">Objetos en custodia</p>
                  <div className="space-y-1">
                    {(custodyItems ?? []).map((c: any) => (
                      <div key={c.id} className="flex items-center gap-2">
                        <span className="text-base shrink-0">📦</span>
                        <span className="text-sm text-gray-700 flex-1">{c.description}</span>
                        {c.location && <span className="text-xs text-gray-400 shrink-0">{c.location}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tiempo registrado */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3">{t('time.title')}</p>
            <TimeTracker
              otId={id}
              currentUserId={user.id}
              timeEntries={timeEntries ?? []}
              totalMinutes={totalMinutes}
            />
          </div>

          {/* Fotos / Drive */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3">Fotos</p>
            <OTGallery
              workOrderId={id}
              vehicleId={ot.vehicle_id}
              attachments={(driveAttachments ?? []) as any[]}
              driveEnabled={driveEnabled}
            />
          </div>

          {/* Timeline */}
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-4">{t('detail.statusHistory')}</p>

            {mergedTimeline.length === 0 ? (
              <p className="text-xs text-gray-400">{t('detail.noHistory')}</p>
            ) : (
              <div className="space-y-3">
                {mergedTimeline.map((entry: any, i: number) => (
                  <div key={entry.id} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className={`w-2.5 h-2.5 rounded-full mt-0.5 shrink-0 ${
                        i === 0
                          ? entry._type === 'audit' ? 'bg-blue-500' : 'bg-slate-700'
                          : entry._type === 'audit' ? 'bg-blue-200' : 'bg-gray-300'
                      }`} />
                      {i < mergedTimeline.length - 1 && <div className="w-px flex-1 bg-gray-100 mt-1" />}
                    </div>
                    <div className="pb-3 min-w-0">
                      <p className="text-xs font-medium text-gray-700">
                        {entry._type === 'audit'
                          ? (AUDIT_EVENT_LABEL[entry.event] ?? entry.event)
                          : (STATUS_LABEL[entry.to_status as WorkOrderStatus] ?? entry.to_status)}
                      </p>
                      {entry._type === 'audit' && entry.event === 'finding.notified' && entry.details?.count && (
                        <p className="text-xs text-gray-400 mt-0.5">{entry.details.count} hallazgo{entry.details.count !== 1 ? 's' : ''} enviado{entry.details.count !== 1 ? 's' : ''} por email</p>
                      )}
                      {entry._type === 'audit' && (entry.event === 'finding.added' || entry.event === 'customer_part.added') && entry.details?.description && (
                        <p className="text-xs text-gray-400 mt-0.5 truncate">{entry.details.description}</p>
                      )}
                      {entry._type === 'audit' && (entry.event === 'finding.customer_approved' || entry.event === 'finding.customer_noted') && entry.details?.description && (
                        <p className="text-xs text-gray-400 mt-0.5 truncate">{entry.details.description}</p>
                      )}
                      {entry._type === 'audit' && entry.event === 'quotation.customer_responded' && (
                        <p className="text-xs text-gray-400 mt-0.5">
                          {entry.details?.items_approved > 0 && `${entry.details.items_approved} aprobado${entry.details.items_approved > 1 ? 's' : ''}`}
                          {entry.details?.items_approved > 0 && entry.details?.items_rejected > 0 && ' · '}
                          {entry.details?.items_rejected > 0 && `${entry.details.items_rejected} rechazado${entry.details.items_rejected > 1 ? 's' : ''}`}
                        </p>
                      )}
                      {entry._type === 'status' && entry.reason && (
                        <p className="text-xs text-gray-400 mt-0.5 truncate">{entry.reason}</p>
                      )}
                      <p className="text-xs text-gray-300 mt-0.5">
                        <LocalDate date={entry.created_at} options={{ day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }} />
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
