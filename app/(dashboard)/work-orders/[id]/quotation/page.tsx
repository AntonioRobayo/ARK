import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { upsertQuotation, addQuotationItem, removeQuotationItem, changeQuotationStatus } from './actions'

function fmt(n: number | null | undefined) {
  if (n == null) return '—'
  return `$${Number(n).toLocaleString('es-CO')}`
}

const ITEM_TYPE_LABEL: Record<string, string> = {
  service: 'Servicio',
  part: 'Repuesto',
  labor: 'Mano de obra',
  other: 'Otro',
}

const QUOT_STATUS: Record<string, string> = {
  draft: 'Borrador',
  sent: 'Enviada',
  approved: 'Aprobada',
  rejected: 'Rechazada',
  expired: 'Expirada',
}

const QUOT_STATUS_COLOR: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-600',
  sent: 'bg-blue-100 text-blue-700',
  approved: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
  expired: 'bg-gray-100 text-gray-400',
}

export default async function QuotationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ sent?: string; error?: string }>
}) {
  const { id } = await params
  const { sent, error } = await searchParams

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const admin = createAdminClient()

  const [{ data: ot }, { data: profile }] = await Promise.all([
    admin.from('work_order').select('id, number, status, tenant_id, customer:customer_id(first_name, last_name), vehicle:vehicle_id(plate, brand, model)').eq('id', id).single(),
    admin.from('user_profile').select('tenant_id').eq('id', user.id).single(),
  ])

  if (!ot) notFound()
  if (ot.tenant_id !== profile?.tenant_id) notFound()

  const customer = Array.isArray(ot.customer) ? ot.customer[0] : ot.customer as any
  const vehicle  = Array.isArray(ot.vehicle)  ? ot.vehicle[0]  : ot.vehicle as any

  const { data: quotations } = await admin
    .from('quotation')
    .select('id, number, status, subtotal, tax_amount, discount_amount, total, notes, created_at, quotation_item(id, description, quantity, unit_price, item_type, tax_rate_snapshot, discount_pct, subtotal)')
    .eq('work_order_id', id)
    .order('created_at', { ascending: false })

  const quotation = quotations?.[0] ?? null
  const items = (quotation?.quotation_item ?? []) as any[]
  const editable = !quotation || quotation.status === 'draft'

  return (
    <div className="max-w-3xl space-y-5">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-gray-400">
        <Link href="/work-orders" className="hover:text-gray-600">Órdenes de Trabajo</Link>
        <span>/</span>
        <Link href={`/work-orders/${id}`} className="hover:text-gray-600">OT-{ot.number}</Link>
        <span>/</span>
        <span className="text-gray-700 font-medium">Cotización</span>
      </div>

      {/* Alertas */}
      {sent === '1' && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-700">
          Cotización enviada al cliente por correo.
        </div>
      )}
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {decodeURIComponent(error)}
        </div>
      )}

      {/* Header */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-900">
              {quotation ? `Cotización ${quotation.number}` : 'Nueva cotización'}
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              {customer?.first_name} {customer?.last_name} · {vehicle?.plate} {vehicle?.brand} {vehicle?.model}
            </p>
          </div>
          {quotation && (
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${QUOT_STATUS_COLOR[quotation.status] ?? 'bg-gray-100 text-gray-600'}`}>
              {QUOT_STATUS[quotation.status] ?? quotation.status}
            </span>
          )}
        </div>

        {/* Crear cotización si no existe */}
        {!quotation && (
          <form action={upsertQuotation} className="mt-4">
            <input type="hidden" name="work_order_id" value={id} />
            <input type="hidden" name="tenant_id" value={ot.tenant_id} />
            <button type="submit" className="px-4 py-2 bg-[#FF7316] text-white text-sm font-medium rounded-lg hover:bg-[#EA580C] transition-colors">
              Crear cotización
            </button>
          </form>
        )}

        {/* Acciones de cotización */}
        {quotation && (
          <div className="mt-4 flex flex-wrap gap-2 pt-4 border-t border-gray-100">
            {quotation.status === 'draft' && items.length > 0 && (
              <form action={changeQuotationStatus}>
                <input type="hidden" name="quotation_id" value={quotation.id} />
                <input type="hidden" name="work_order_id" value={id} />
                <input type="hidden" name="status" value="sent" />
                <button type="submit" className="text-xs px-3 py-1.5 border border-blue-300 text-blue-700 rounded-lg hover:bg-blue-50 transition-colors">
                  Enviar al cliente
                </button>
              </form>
            )}
            {(quotation.status === 'draft' || quotation.status === 'sent') && (
              <form action={changeQuotationStatus}>
                <input type="hidden" name="quotation_id" value={quotation.id} />
                <input type="hidden" name="work_order_id" value={id} />
                <input type="hidden" name="status" value="approved" />
                <button type="submit" className="text-xs px-3 py-1.5 border border-green-300 text-green-700 rounded-lg hover:bg-green-50 transition-colors">
                  Marcar como aprobada
                </button>
              </form>
            )}
            {quotation.status === 'sent' && (
              <form action={changeQuotationStatus}>
                <input type="hidden" name="quotation_id" value={quotation.id} />
                <input type="hidden" name="work_order_id" value={id} />
                <input type="hidden" name="status" value="rejected" />
                <button type="submit" className="text-xs px-3 py-1.5 border border-red-300 text-red-700 rounded-lg hover:bg-red-50 transition-colors">
                  Rechazada por cliente
                </button>
              </form>
            )}
            {['approved', 'rejected', 'expired'].includes(quotation.status) && (
              <form action={upsertQuotation}>
                <input type="hidden" name="work_order_id" value={id} />
                <input type="hidden" name="tenant_id" value={ot.tenant_id} />
                <button type="submit" className="text-xs px-3 py-1.5 bg-[#FF7316] hover:bg-[#EA580C] text-white font-medium rounded-lg transition-colors">
                  + Nueva cotización
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Ítems */}
      {quotation && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">Ítems de la cotización</h2>

          {items.length === 0 ? (
            <p className="text-xs text-gray-400 italic mb-4">Sin ítems. Agrega servicios o repuestos abajo.</p>
          ) : (
            <div className="space-y-2 mb-4">
              {/* Header */}
              <div className="grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-2 text-xs font-medium text-gray-500 pb-1 border-b border-gray-100">
                <span>Descripción</span>
                <span className="text-right">Cant.</span>
                <span className="text-right">P. unitario</span>
                <span className="text-right">Subtotal</span>
                <span />
              </div>
              {items.map((item: any) => (
                <div key={item.id} className="grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-2 items-center text-sm py-1 border-b border-gray-50">
                  <div>
                    <p className="text-gray-900">{item.description}</p>
                    <span className="text-xs text-gray-400">{ITEM_TYPE_LABEL[item.item_type] ?? item.item_type}</span>
                  </div>
                  <span className="text-right text-gray-700">{item.quantity}</span>
                  <span className="text-right text-gray-700">{fmt(item.unit_price)}</span>
                  <span className="text-right font-medium text-gray-900">{fmt(item.subtotal)}</span>
                  {editable && (
                    <form action={removeQuotationItem}>
                      <input type="hidden" name="item_id" value={item.id} />
                      <input type="hidden" name="quotation_id" value={quotation.id} />
                      <input type="hidden" name="work_order_id" value={id} />
                      <input type="hidden" name="item_subtotal" value={item.subtotal ?? 0} />
                      <input type="hidden" name="current_total" value={quotation.total ?? 0} />
                      <button type="submit" className="text-red-400 hover:text-red-600 text-xs w-6 h-6 flex items-center justify-center">✕</button>
                    </form>
                  )}
                </div>
              ))}

              {/* Totales */}
              <div className="pt-2 space-y-1 text-sm">
                {quotation.tax_amount > 0 && (
                  <div className="flex justify-between text-gray-500">
                    <span>Subtotal</span><span>{fmt(quotation.subtotal)}</span>
                  </div>
                )}
                {quotation.tax_amount > 0 && (
                  <div className="flex justify-between text-gray-500">
                    <span>IVA</span><span>{fmt(quotation.tax_amount)}</span>
                  </div>
                )}
                {quotation.discount_amount > 0 && (
                  <div className="flex justify-between text-gray-500">
                    <span>Descuento</span><span>-{fmt(quotation.discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-gray-900 pt-1 border-t border-gray-200">
                  <span>Total</span><span>{fmt(quotation.total)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Agregar ítem */}
          {editable && (
            <div className="border-t border-gray-100 pt-4">
              <h3 className="text-xs font-semibold text-gray-600 mb-3">Agregar ítem</h3>
              <form action={addQuotationItem} className="space-y-3">
                <input type="hidden" name="quotation_id" value={quotation.id} />
                <input type="hidden" name="work_order_id" value={id} />
                <input type="hidden" name="current_total" value={quotation.total ?? 0} />

                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <input name="description" type="text" required placeholder="Descripción del servicio o repuesto"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400" />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Tipo</label>
                    <select name="item_type" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400">
                      <option value="service">Servicio</option>
                      <option value="part">Repuesto</option>
                      <option value="labor">Mano de obra</option>
                      <option value="other">Otro</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Cantidad</label>
                    <input name="quantity" type="number" defaultValue="1" min="0.01" step="0.01"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400" />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Precio unitario (COP)</label>
                    <input name="unit_price" type="number" defaultValue="0" min="0"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400" />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">IVA %</label>
                    <select name="tax_rate" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400">
                      <option value="0">0%</option>
                      <option value="5">5%</option>
                      <option value="19">19%</option>
                    </select>
                  </div>
                </div>

                <button type="submit" className="w-full py-2 bg-slate-700 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors">
                  + Agregar ítem
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Volver */}
      <div>
        <Link href={`/work-orders/${id}`} className="text-sm text-gray-400 hover:text-gray-600">
          ← Volver a la OT
        </Link>
      </div>
    </div>
  )
}
