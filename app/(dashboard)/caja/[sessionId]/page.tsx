import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { LocalDate } from '@/components/local-date'
import { AddMovementButton, CloseSessionButton } from '../CajaActions'
import type { PaymentMethod, CashBreakdown } from '../CajaActions'

const CAJA_ROLES = ['owner', 'admin', 'shop_manager', 'receptionist']

function formatCOP(cents: number) {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(cents / 100)
}

function isCashType(type: string | null | undefined): boolean {
  return !type || type === 'cash'
}

const TYPE_ICONS: Record<string, string> = {
  cash: '💵',
  card: '💳',
  transfer: '🏦',
  qr: '📱',
  other: '🔄',
}

export default async function CajaSessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params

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

  const canOperate = CAJA_ROLES.includes(profile.role ?? '')
  const tenantId = profile.tenant_id

  const [
    { data: session },
    { data: movements },
    { data: eventLog },
    { data: paymentMethods },
  ] = await Promise.all([
    adminClient
      .from('cash_session')
      .select(`
        id, status, opening_amount, opened_at, opening_notes,
        closed_at, closing_expected, closing_counted, closing_diff, closing_notes,
        cash_register:register_id(id, name),
        opened_by_profile:opened_by(first_name, last_name),
        closed_by_profile:closed_by(first_name, last_name)
      `)
      .eq('id', sessionId)
      .eq('tenant_id', tenantId)
      .single(),

    adminClient
      .from('cash_movement')
      .select(`
        id, movement_type, amount, concept, created_at, work_order_id,
        created_by_profile:created_by(first_name, last_name),
        payment_method:payment_method_id(id, name, type)
      `)
      .eq('session_id', sessionId)
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: true }),

    adminClient
      .from('cash_event_log')
      .select(`
        id, event_type, description, performed_at, metadata,
        performed_by_profile:performed_by(first_name, last_name)
      `)
      .eq('session_id', sessionId)
      .eq('tenant_id', tenantId)
      .order('performed_at', { ascending: true }),

    adminClient
      .from('payment_method')
      .select('id, name, type, is_active')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name'),
  ])

  if (!session) return notFound()

  const register = Array.isArray(session.cash_register)
    ? session.cash_register[0] as any
    : session.cash_register as any
  const opener = Array.isArray(session.opened_by_profile)
    ? session.opened_by_profile[0] as any
    : session.opened_by_profile as any
  const closer = Array.isArray(session.closed_by_profile)
    ? session.closed_by_profile[0] as any
    : session.closed_by_profile as any

  const isOpen = session.status === 'open'

  // Calculate totals by payment method
  let cashIncomes = 0
  let totalWithdrawals = 0
  let totalIncomes = 0
  const nonCashMap = new Map<string, { type: string; total: number }>()
  const methodTotals = new Map<string, { name: string; type: string; incomes: number; count: number }>()

  for (const m of movements ?? []) {
    const pm = Array.isArray(m.payment_method) ? m.payment_method[0] : m.payment_method as any
    const pmType: string | null = pm?.type ?? null
    const pmName: string = pm?.name ?? 'Efectivo'

    if (m.movement_type === 'withdrawal') {
      totalWithdrawals += m.amount
    } else {
      totalIncomes += m.amount
      const key = pm?.id ?? 'cash'
      const existing = methodTotals.get(key)
      if (existing) {
        existing.incomes += m.amount
        existing.count += 1
      } else {
        methodTotals.set(key, { name: pmName, type: pmType ?? 'cash', incomes: m.amount, count: 1 })
      }

      if (isCashType(pmType)) {
        cashIncomes += m.amount
      } else {
        const existing2 = nonCashMap.get(pmName)
        if (existing2) {
          existing2.total += m.amount
        } else {
          nonCashMap.set(pmName, { type: pmType ?? 'other', total: m.amount })
        }
      }
    }
  }

  const expectedNow = (session.opening_amount ?? 0) + cashIncomes - totalWithdrawals

  const cashBreakdown: CashBreakdown = {
    cashExpected: expectedNow,
    nonCashTotals: Array.from(nonCashMap.entries()).map(([name, v]) => ({
      name,
      type: v.type,
      total: v.total,
    })),
    totalIncomes,
    totalWithdrawals,
  }

  const methods: PaymentMethod[] = (paymentMethods ?? []) as PaymentMethod[]

  const diff = session.closing_diff ?? 0

  return (
    <div className="max-w-3xl">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Link href="/caja" className="text-gray-400 hover:text-gray-600 text-sm">← Caja</Link>
        <h1 className="text-xl font-bold text-gray-900">
          {register?.name ?? 'Sesión'}
        </h1>
        <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${
          isOpen
            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            : 'bg-gray-100 text-gray-500'
        }`}>
          {isOpen ? 'Abierta' : 'Cerrada'}
        </span>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <div className="bg-white rounded-xl border border-gray-200 px-4 py-3">
          <p className="text-xs text-gray-400 mb-1">Apertura</p>
          <p className="font-semibold text-gray-900 font-mono text-sm">{formatCOP(session.opening_amount ?? 0)}</p>
        </div>
        <div className="bg-white rounded-xl border border-emerald-200 px-4 py-3">
          <p className="text-xs text-emerald-600 mb-1">↓ Ingresos totales</p>
          <p className="font-semibold text-emerald-700 font-mono text-sm">{formatCOP(totalIncomes)}</p>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 px-4 py-3">
          <p className="text-xs text-amber-600 mb-1">↑ Retiros</p>
          <p className="font-semibold text-amber-700 font-mono text-sm">{formatCOP(totalWithdrawals)}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-300 px-4 py-3">
          <p className="text-xs text-gray-500 mb-1">💵 Efectivo en caja</p>
          <p className="font-semibold text-gray-900 font-mono text-sm">
            {formatCOP(isOpen ? expectedNow : (session.closing_expected ?? expectedNow))}
          </p>
        </div>
      </div>

      {/* Payment method breakdown */}
      {methodTotals.size > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden mb-6">
          <div className="px-5 py-3 border-b border-gray-100 flex justify-between items-center">
            <h2 className="text-sm font-semibold text-gray-700">Ingresos por medio de pago</h2>
            <span className="text-xs text-gray-400">{movements?.filter(m => m.movement_type === 'income').length ?? 0} cobros</span>
          </div>
          <div className="divide-y divide-gray-50">
            {Array.from(methodTotals.values()).map(mt => (
              <div key={mt.name} className="px-5 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-base">{TYPE_ICONS[mt.type] ?? '💰'}</span>
                  <div>
                    <p className="text-sm font-medium text-gray-800">{mt.name}</p>
                    <p className="text-xs text-gray-400">{mt.count} cobro{mt.count !== 1 ? 's' : ''}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold font-mono text-gray-900">{formatCOP(mt.incomes)}</p>
                  {isCashType(mt.type) ? (
                    <p className="text-xs text-emerald-600">Entra a caja física</p>
                  ) : (
                    <p className="text-xs text-gray-400">No afecta caja física</p>
                  )}
                </div>
              </div>
            ))}
          </div>
          {totalWithdrawals > 0 && (
            <div className="border-t border-gray-100 px-5 py-3 flex items-center justify-between bg-amber-50/40">
              <div className="flex items-center gap-2.5">
                <span className="text-base">↑</span>
                <p className="text-sm font-medium text-amber-700">Retiros de efectivo</p>
              </div>
              <p className="text-sm font-semibold font-mono text-amber-700">−{formatCOP(totalWithdrawals)}</p>
            </div>
          )}
          <div className="border-t border-gray-200 px-5 py-3 flex items-center justify-between bg-gray-50">
            <p className="text-sm font-semibold text-gray-700">💵 Efectivo esperado en caja</p>
            <p className="text-sm font-bold font-mono text-gray-900">
              {formatCOP(isOpen ? expectedNow : (session.closing_expected ?? expectedNow))}
            </p>
          </div>
        </div>
      )}

      {/* Open/Close info */}
      <div className="bg-white rounded-xl border border-gray-200 px-5 py-4 mb-6 space-y-2">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
          <div>
            <span className="text-gray-400 mr-1">Abierta por:</span>
            <span className="font-medium text-gray-700">
              {opener ? [opener.first_name, opener.last_name].filter(Boolean).join(' ') : '—'}
            </span>
          </div>
          <div>
            <span className="text-gray-400 mr-1">el</span>
            <span className="text-gray-600">
              <LocalDate date={session.opened_at} options={{ day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }} />
            </span>
          </div>
          {session.opening_notes && (
            <span className="text-gray-400 italic">"{session.opening_notes}"</span>
          )}
        </div>
        {!isOpen && closer && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm border-t border-gray-100 pt-2">
            <div>
              <span className="text-gray-400 mr-1">Cerrada por:</span>
              <span className="font-medium text-gray-700">
                {[closer.first_name, closer.last_name].filter(Boolean).join(' ')}
              </span>
            </div>
            <div>
              <span className="text-gray-400 mr-1">el</span>
              <span className="text-gray-600">
                {session.closed_at && (
                  <LocalDate date={session.closed_at} options={{ day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }} />
                )}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Closing summary (if closed) */}
      {!isOpen && (
        <div className={`rounded-xl border px-5 py-4 mb-6 ${
          diff === 0
            ? 'bg-emerald-50 border-emerald-200'
            : diff > 0
            ? 'bg-blue-50 border-blue-200'
            : 'bg-red-50 border-red-200'
        }`}>
          <p className={`text-sm font-semibold mb-3 ${
            diff === 0 ? 'text-emerald-700' : diff > 0 ? 'text-blue-700' : 'text-red-600'
          }`}>
            {diff === 0 ? '✓ Cuadre perfecto' : diff > 0 ? '↑ Sobrante en cierre' : '↓ Faltante en cierre'}
          </p>
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <p className="text-xs text-gray-500 mb-0.5">Efectivo esperado</p>
              <p className="font-semibold font-mono text-gray-800">{formatCOP(session.closing_expected ?? 0)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 mb-0.5">Conteo físico</p>
              <p className="font-semibold font-mono text-gray-800">{formatCOP(session.closing_counted ?? 0)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 mb-0.5">Diferencia</p>
              <p className={`font-semibold font-mono ${diff === 0 ? 'text-gray-400' : diff > 0 ? 'text-blue-700' : 'text-red-600'}`}>
                {diff === 0 ? '—' : (diff > 0 ? '+' : '') + formatCOP(diff)}
              </p>
            </div>
          </div>
          {session.closing_notes && (
            <p className="text-xs text-gray-500 mt-2 italic">"{session.closing_notes}"</p>
          )}
        </div>
      )}

      {/* Actions (only if open) */}
      {isOpen && canOperate && (
        <div className="flex gap-3 mb-6">
          <AddMovementButton
            sessionId={session.id}
            registerName={register?.name ?? ''}
            paymentMethods={methods}
          />
          <CloseSessionButton
            sessionId={session.id}
            registerName={register?.name ?? ''}
            cashBreakdown={cashBreakdown}
          />
        </div>
      )}

      {/* Movements list */}
      <div className="mb-8">
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
          Movimientos ({movements?.length ?? 0})
        </h2>
        {!movements || movements.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-400 text-sm">
            Sin movimientos registrados
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="divide-y divide-gray-50">
              {movements.map(m => {
                const createdBy = Array.isArray(m.created_by_profile)
                  ? m.created_by_profile[0] as any
                  : m.created_by_profile as any
                const creatorName = createdBy
                  ? [createdBy.first_name, createdBy.last_name].filter(Boolean).join(' ')
                  : '—'
                const pm = Array.isArray(m.payment_method) ? m.payment_method[0] : m.payment_method as any
                const pmName: string = pm?.name ?? 'Efectivo'
                const pmType: string = pm?.type ?? 'cash'
                const isIncome = m.movement_type === 'income'

                return (
                  <div key={m.id} className="px-5 py-3 flex items-center gap-4">
                    <div className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                      isIncome ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                    }`}>
                      {isIncome ? '↓' : '↑'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{m.concept}</p>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                        <span className="text-xs text-gray-400">
                          <LocalDate date={m.created_at} options={{ day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }} />
                        </span>
                        <span className="text-xs text-gray-400">Por: {creatorName}</span>
                        {isIncome && (
                          <span className="text-xs text-gray-500 flex items-center gap-1">
                            <span>{TYPE_ICONS[pmType] ?? '💰'}</span>
                            {pmName}
                          </span>
                        )}
                        {m.work_order_id && (
                          <Link href={`/work-orders/${m.work_order_id}`} className="text-xs text-orange-600 hover:underline">
                            Ver OT
                          </Link>
                        )}
                      </div>
                    </div>
                    <p className={`text-sm font-semibold font-mono shrink-0 ${
                      isIncome ? 'text-emerald-600' : 'text-amber-600'
                    }`}>
                      {isIncome ? '+' : '-'}{formatCOP(m.amount)}
                    </p>
                  </div>
                )
              })}
            </div>
            {/* Totals footer */}
            <div className="border-t border-gray-100 bg-gray-50 px-5 py-3 flex justify-end gap-6 text-sm">
              <span className="text-emerald-600 font-medium">
                ↓ Ingresos: <span className="font-mono font-semibold">{formatCOP(totalIncomes)}</span>
              </span>
              <span className="text-amber-600 font-medium">
                ↑ Retiros: <span className="font-mono font-semibold">{formatCOP(totalWithdrawals)}</span>
              </span>
              <span className="text-gray-700 font-medium">
                💵 Efectivo en caja: <span className="font-mono font-semibold">
                  {formatCOP(isOpen ? expectedNow : (session.closing_expected ?? expectedNow))}
                </span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Audit event log */}
      {eventLog && eventLog.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
            Registro de auditoría
          </h2>
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="divide-y divide-gray-50">
              {eventLog.map(e => {
                const actor = Array.isArray(e.performed_by_profile)
                  ? e.performed_by_profile[0] as any
                  : e.performed_by_profile as any
                const actorName = actor
                  ? [actor.first_name, actor.last_name].filter(Boolean).join(' ')
                  : '—'

                const eventColors: Record<string, string> = {
                  session_opened: 'bg-emerald-50 text-emerald-700',
                  session_closed: 'bg-gray-100 text-gray-600',
                  movement_added: 'bg-blue-50 text-blue-700',
                }
                const eventLabels: Record<string, string> = {
                  session_opened: 'Apertura',
                  session_closed: 'Cierre',
                  movement_added: 'Movimiento',
                }

                return (
                  <div key={e.id} className="px-5 py-3 flex items-start gap-3">
                    <span className={`shrink-0 mt-0.5 text-xs font-medium px-2 py-0.5 rounded-full ${
                      eventColors[e.event_type] ?? 'bg-gray-100 text-gray-500'
                    }`}>
                      {eventLabels[e.event_type] ?? e.event_type}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-800">{e.description}</p>
                      <div className="flex flex-wrap gap-x-3 mt-0.5">
                        <span className="text-xs text-gray-400">
                          <LocalDate date={e.performed_at} options={{ day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }} />
                        </span>
                        <span className="text-xs text-gray-400">Por: {actorName}</span>
                      </div>
                      {e.metadata && Object.keys(e.metadata as object).length > 0 && (
                        <details className="mt-1">
                          <summary className="text-xs text-gray-400 cursor-pointer hover:text-gray-600">Ver detalle</summary>
                          <pre className="mt-1 text-xs bg-gray-50 rounded p-2 overflow-x-auto text-gray-600 font-mono">
                            {JSON.stringify(e.metadata, null, 2)}
                          </pre>
                        </details>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
