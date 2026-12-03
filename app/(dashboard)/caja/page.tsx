import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { LocalDate } from '@/components/local-date'
import { OpenSessionButton, AddMovementButton, CloseSessionButton } from './CajaActions'
import type { PaymentMethod, CashBreakdown } from './CajaActions'

const CAJA_ROLES = ['owner', 'admin', 'shop_manager', 'receptionist']

function formatCOP(cents: number) {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(cents / 100)
}

function isCashType(type: string | null | undefined): boolean {
  return !type || type === 'cash'
}

export default async function CajaPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role, branch_id, active_cash_session_id')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) redirect('/dashboard')

  const canOperate = CAJA_ROLES.includes(profile.role ?? '')
  const tenantId = profile.tenant_id

  const [
    { data: registers },
    { data: openSessions },
    { data: closedSessions },
    { data: paymentMethods },
  ] = await Promise.all([
    adminClient
      .from('cash_register')
      .select('id, name, branch_id, is_active')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .eq('is_deleted', false)
      .order('name'),

    adminClient
      .from('cash_session')
      .select(`
        id, register_id, opening_amount, opened_at, opening_notes,
        opened_by_profile:opened_by(first_name, last_name),
        cash_movement(movement_type, amount, payment_method:payment_method_id(type, name))
      `)
      .eq('tenant_id', tenantId)
      .eq('status', 'open'),

    adminClient
      .from('cash_session')
      .select(`
        id, register_id, opened_at, closed_at, opening_amount,
        closing_expected, closing_counted, closing_diff,
        opened_by_profile:opened_by(first_name, last_name),
        closed_by_profile:closed_by(first_name, last_name),
        cash_register:register_id(name)
      `)
      .eq('tenant_id', tenantId)
      .eq('status', 'closed')
      .order('closed_at', { ascending: false })
      .limit(20),

    adminClient
      .from('payment_method')
      .select('id, name, type, is_active')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name'),
  ])

  const openByRegister = new Map<string, NonNullable<typeof openSessions>[number]>()
  for (const s of openSessions ?? []) {
    openByRegister.set(s.register_id, s)
  }

  const visibleRegisters = (registers ?? []).filter(r =>
    !profile.branch_id || !r.branch_id || r.branch_id === profile.branch_id
  )

  const methods: PaymentMethod[] = (paymentMethods ?? []) as PaymentMethod[]

  function buildCashBreakdown(session: NonNullable<typeof openSessions>[number]): CashBreakdown {
    const movements = (session as any).cash_movement ?? []
    let cashIncomes = 0
    let totalWithdrawals = 0
    let totalIncomes = 0
    const nonCashMap = new Map<string, { type: string; total: number }>()

    for (const m of movements) {
      const pm = Array.isArray(m.payment_method) ? m.payment_method[0] : m.payment_method
      const pmType: string | null = pm?.type ?? null
      const pmName: string = pm?.name ?? 'Efectivo'

      if (m.movement_type === 'withdrawal') {
        totalWithdrawals += m.amount
      } else {
        totalIncomes += m.amount
        if (isCashType(pmType)) {
          cashIncomes += m.amount
        } else {
          const existing = nonCashMap.get(pmName)
          if (existing) {
            existing.total += m.amount
          } else {
            nonCashMap.set(pmName, { type: pmType ?? 'other', total: m.amount })
          }
        }
      }
    }

    return {
      cashExpected: (session.opening_amount ?? 0) + cashIncomes - totalWithdrawals,
      nonCashTotals: Array.from(nonCashMap.entries()).map(([name, v]) => ({
        name,
        type: v.type,
        total: v.total,
      })),
      totalIncomes,
      totalWithdrawals,
    }
  }

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Caja</h1>
          <p className="text-sm text-gray-400 mt-0.5">
            {openSessions && openSessions.length > 0
              ? `${openSessions.length} caja${openSessions.length !== 1 ? 's' : ''} abierta${openSessions.length !== 1 ? 's' : ''}`
              : 'Sin cajas abiertas'}
          </p>
        </div>
        {canOperate && (
          <Link
            href="/settings/cash-registers"
            className="text-sm text-gray-400 hover:text-gray-600 transition-colors"
          >
            Configurar cajas →
          </Link>
        )}
      </div>

      {/* Registers grid */}
      {visibleRegisters.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl p-16 text-center text-gray-400 mb-6">
          <p className="text-4xl mb-3">🏧</p>
          <p className="font-medium text-gray-600">No hay cajas configuradas</p>
          {canOperate && (
            <Link href="/settings/cash-registers" className="text-sm text-orange-600 hover:underline mt-2 inline-block">
              Configurar cajas →
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          {visibleRegisters.map(register => {
            const session = openByRegister.get(register.id)
            const isOpen = !!session
            const opener = session
              ? (Array.isArray(session.opened_by_profile)
                  ? session.opened_by_profile[0]
                  : session.opened_by_profile) as any
              : null
            const openerName = opener
              ? [opener.first_name, opener.last_name].filter(Boolean).join(' ')
              : null

            const cashBreakdown = session ? buildCashBreakdown(session) : null

            return (
              <div
                key={register.id}
                className={`bg-white rounded-xl border-2 p-5 transition-all ${
                  isOpen ? 'border-emerald-300 shadow-sm shadow-emerald-100' : 'border-gray-200'
                }`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🏧</span>
                    <h3 className="font-semibold text-gray-900 text-sm">{register.name}</h3>
                  </div>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                    isOpen
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-gray-100 text-gray-400'
                  }`}>
                    {isOpen ? 'Abierta' : 'Cerrada'}
                  </span>
                </div>

                {isOpen && session && cashBreakdown && (
                  <div className="mb-4 space-y-1">
                    <p className="text-xs text-gray-500">
                      Apertura: <span className="font-medium text-gray-700">{formatCOP(session.opening_amount ?? 0)}</span>
                    </p>
                    <p className="text-xs text-gray-500">
                      Efectivo esperado: <span className="font-medium text-emerald-700">{formatCOP(cashBreakdown.cashExpected)}</span>
                    </p>
                    {cashBreakdown.nonCashTotals.length > 0 && (
                      <p className="text-xs text-gray-400">
                        + {formatCOP(cashBreakdown.totalIncomes - cashBreakdown.totalWithdrawals - (cashBreakdown.cashExpected - (session.opening_amount ?? 0)))} otros medios
                      </p>
                    )}
                    {openerName && (
                      <p className="text-xs text-gray-400">Por: {openerName}</p>
                    )}
                    <p className="text-xs text-gray-400">
                      <LocalDate date={session.opened_at} options={{ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }} />
                    </p>
                    <Link
                      href={`/caja/${session.id}`}
                      className="text-xs text-orange-600 hover:underline font-medium"
                    >
                      Ver detalle →
                    </Link>
                  </div>
                )}

                {canOperate && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {!isOpen && (
                      <OpenSessionButton registerId={register.id} registerName={register.name} />
                    )}
                    {isOpen && session && cashBreakdown && (
                      <>
                        <AddMovementButton
                          sessionId={session.id}
                          registerName={register.name}
                          paymentMethods={methods}
                        />
                        <CloseSessionButton
                          sessionId={session.id}
                          registerName={register.name}
                          cashBreakdown={cashBreakdown}
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Recent closed sessions */}
      {closedSessions && closedSessions.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">Últimas sesiones cerradas</h2>
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Caja</th>
                    <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 hidden sm:table-cell">Apertura</th>
                    <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 hidden md:table-cell">Cierre</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-gray-500">Esperado</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-gray-500">Contado</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-gray-500 hidden sm:table-cell">Diferencia</th>
                    <th className="px-4 py-3 w-10" />
                  </tr>
                </thead>
                <tbody>
                  {closedSessions.map(s => {
                    const reg = Array.isArray(s.cash_register) ? s.cash_register[0] : s.cash_register as any
                    const diff = s.closing_diff ?? 0
                    return (
                      <tr key={s.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                        <td className="px-4 py-3 font-medium text-gray-800">{reg?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-gray-500 hidden sm:table-cell text-xs">
                          {s.opened_at
                            ? <LocalDate date={s.opened_at} options={{ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }} />
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-gray-500 hidden md:table-cell text-xs">
                          {s.closed_at
                            ? <LocalDate date={s.closed_at} options={{ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }} />
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-right text-gray-700 font-mono text-xs">
                          {s.closing_expected != null ? formatCOP(s.closing_expected) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right text-gray-700 font-mono text-xs">
                          {s.closing_counted != null ? formatCOP(s.closing_counted) : '—'}
                        </td>
                        <td className={`px-4 py-3 text-right font-mono text-xs font-semibold hidden sm:table-cell ${
                          diff === 0 ? 'text-gray-400' : diff > 0 ? 'text-blue-600' : 'text-red-500'
                        }`}>
                          {s.closing_diff != null
                            ? (diff === 0 ? '—' : (diff > 0 ? '+' : '') + formatCOP(diff))
                            : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <Link
                            href={`/caja/${s.id}`}
                            className="text-xs text-gray-400 hover:text-orange-600 transition-colors"
                          >
                            Ver
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
