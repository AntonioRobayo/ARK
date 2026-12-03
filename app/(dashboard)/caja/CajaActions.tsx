'use client'

import { useState, useTransition, useRef } from 'react'
import { openCashSession, closeCashSession, addCashMovement } from './actions'

export type PaymentMethod = {
  id: string
  name: string
  type: string
  is_active: boolean
}

export type CashBreakdown = {
  cashExpected: number
  nonCashTotals: { name: string; type: string; total: number }[]
  totalIncomes: number
  totalWithdrawals: number
}

function formatCOP(cents: number) {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(cents / 100)
}

const TYPE_ICONS: Record<string, string> = {
  cash: '💵',
  card: '💳',
  transfer: '🏦',
  qr: '📱',
  other: '🔄',
}

// ─── Open Session Modal ───────────────────────────────────────────────────────
export function OpenSessionButton({ registerId, registerName }: { registerId: string; registerName: string }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await openCashSession(fd)
      setOpen(false)
    })
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
      >
        Abrir caja
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm">
            <div className="px-6 py-5 border-b border-gray-100">
              <h2 className="font-semibold text-gray-900">Abrir caja</h2>
              <p className="text-sm text-gray-400 mt-0.5">{registerName}</p>
            </div>
            <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
              <input type="hidden" name="register_id" value={registerId} />
              <div>
                <label className="block text-xs text-gray-500 mb-1">Monto de apertura en efectivo</label>
                <input
                  name="opening_amount"
                  type="number"
                  min="0"
                  step="1000"
                  defaultValue="0"
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  placeholder="0"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Notas (opcional)</label>
                <textarea
                  name="opening_notes"
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400 resize-none"
                  placeholder="Efectivo inicial, billetes de denominación, etc."
                />
              </div>
              <div className="flex gap-3 pt-1">
                <button
                  type="submit"
                  disabled={pending}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-medium py-2 rounded-lg text-sm transition-colors"
                >
                  {pending ? 'Abriendo…' : 'Abrir caja'}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium py-2 rounded-lg text-sm transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

// ─── Movement Modal ───────────────────────────────────────────────────────────
export function AddMovementButton({
  sessionId,
  registerName,
  paymentMethods,
}: {
  sessionId: string
  registerName: string
  paymentMethods: PaymentMethod[]
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [movementType, setMovementType] = useState<'income' | 'withdrawal'>('income')
  const formRef = useRef<HTMLFormElement>(null)

  const activeMethods = paymentMethods.filter(m => m.is_active)
  const cashMethod = activeMethods.find(m => m.type === 'cash')
  const isWithdrawal = movementType === 'withdrawal'

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await addCashMovement(fd)
      formRef.current?.reset()
      setMovementType('income')
      setOpen(false)
    })
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="bg-[#FF7316] hover:bg-[#EA580C] text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
      >
        + Movimiento
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm">
            <div className="px-6 py-5 border-b border-gray-100">
              <h2 className="font-semibold text-gray-900">Registrar movimiento</h2>
              <p className="text-sm text-gray-400 mt-0.5">{registerName}</p>
            </div>
            <form ref={formRef} onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
              <input type="hidden" name="session_id" value={sessionId} />

              {/* Movement type */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMovementType('income')}
                  className={`py-2.5 rounded-xl text-sm font-medium border-2 transition-colors ${
                    movementType === 'income'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-gray-200 text-gray-500 hover:border-gray-300'
                  }`}
                >
                  ↓ Ingreso
                </button>
                <button
                  type="button"
                  onClick={() => setMovementType('withdrawal')}
                  className={`py-2.5 rounded-xl text-sm font-medium border-2 transition-colors ${
                    movementType === 'withdrawal'
                      ? 'border-amber-500 bg-amber-50 text-amber-700'
                      : 'border-gray-200 text-gray-500 hover:border-gray-300'
                  }`}
                >
                  ↑ Retiro
                </button>
              </div>
              <input type="hidden" name="movement_type" value={movementType} />

              {/* Payment method — only for income */}
              {!isWithdrawal && activeMethods.length > 0 && (
                <div>
                  <label className="block text-xs text-gray-500 mb-1.5">Medio de pago</label>
                  <div className="grid grid-cols-2 gap-2">
                    {activeMethods.map(pm => (
                      <label key={pm.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="payment_method_id"
                          value={pm.id}
                          defaultChecked={pm.type === 'cash'}
                          className="accent-[#FF7316]"
                        />
                        <span className="text-sm text-gray-700">
                          {TYPE_ICONS[pm.type] ?? '💰'} {pm.name}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Withdrawal: always efectivo, no payment method needed */}
              {isWithdrawal && (
                <div className="bg-amber-50 rounded-xl px-3 py-2 text-xs text-amber-700 flex items-center gap-2">
                  <span>💵</span>
                  <span>Los retiros siempre se descuentan del efectivo físico</span>
                </div>
              )}

              {/* Amount */}
              <div>
                <label className="block text-xs text-gray-500 mb-1">Monto</label>
                <input
                  name="amount"
                  type="number"
                  min="1"
                  step="1000"
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
                  placeholder="0"
                />
              </div>

              {/* Concept */}
              <div>
                <label className="block text-xs text-gray-500 mb-1">Concepto</label>
                <input
                  name="concept"
                  type="text"
                  required
                  maxLength={200}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
                  placeholder={isWithdrawal ? 'Gastos de operación, cambio, etc.' : 'Pago OT #123, pago de servicio, etc.'}
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="submit"
                  disabled={pending}
                  className="flex-1 bg-[#FF7316] hover:bg-[#EA580C] disabled:opacity-60 text-white font-medium py-2 rounded-lg text-sm transition-colors"
                >
                  {pending ? 'Guardando…' : 'Registrar'}
                </button>
                <button
                  type="button"
                  onClick={() => { setOpen(false); setMovementType('income') }}
                  className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium py-2 rounded-lg text-sm transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

// ─── Close Session Modal ──────────────────────────────────────────────────────
export function CloseSessionButton({
  sessionId,
  registerName,
  cashBreakdown,
}: {
  sessionId: string
  registerName: string
  cashBreakdown: CashBreakdown
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [counted, setCounted] = useState('')

  const diff = counted !== '' ? Math.round(parseFloat(counted) * 100) - cashBreakdown.cashExpected : null
  const needsNotes = diff !== null && diff !== 0
  const totalNonCash = cashBreakdown.nonCashTotals.reduce((s, m) => s + m.total, 0)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await closeCashSession(fd)
      setOpen(false)
    })
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="border border-red-200 text-red-600 hover:bg-red-50 text-sm font-medium px-4 py-2 rounded-lg transition-colors"
      >
        Cerrar caja
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm my-auto">
            <div className="px-6 py-5 border-b border-gray-100">
              <h2 className="font-semibold text-gray-900">Cerrar caja</h2>
              <p className="text-sm text-gray-400 mt-0.5">{registerName}</p>
            </div>
            <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
              <input type="hidden" name="session_id" value={sessionId} />
              <input type="hidden" name="closing_counted" value={counted} />

              {/* Resumen de cobros por medio de pago */}
              <div className="bg-gray-50 rounded-xl divide-y divide-gray-100 overflow-hidden">
                <div className="px-4 py-2 flex justify-between text-xs font-medium text-gray-500 uppercase tracking-wide">
                  <span>Cobros de la sesión</span>
                  <span>Total</span>
                </div>

                {/* Efectivo */}
                <div className="px-4 py-2.5 flex justify-between text-sm">
                  <span className="text-gray-700 flex items-center gap-1.5">
                    <span>💵</span> Efectivo recibido
                  </span>
                  <span className="font-mono font-medium text-gray-800">
                    {formatCOP(cashBreakdown.totalIncomes - totalNonCash < 0 ? 0 : cashBreakdown.totalIncomes - totalNonCash)}
                  </span>
                </div>

                {/* Otros medios */}
                {cashBreakdown.nonCashTotals.map(m => (
                  <div key={m.name} className="px-4 py-2.5 flex justify-between text-sm">
                    <span className="text-gray-600 flex items-center gap-1.5">
                      <span>{TYPE_ICONS[m.type] ?? '🔄'}</span> {m.name}
                    </span>
                    <span className="font-mono text-gray-700">{formatCOP(m.total)}</span>
                  </div>
                ))}

                {/* Retiros */}
                {cashBreakdown.totalWithdrawals > 0 && (
                  <div className="px-4 py-2.5 flex justify-between text-sm text-amber-700">
                    <span className="flex items-center gap-1.5">
                      <span>↑</span> Retiros de efectivo
                    </span>
                    <span className="font-mono">−{formatCOP(cashBreakdown.totalWithdrawals)}</span>
                  </div>
                )}

                {/* Efectivo esperado en caja física */}
                <div className="px-4 py-3 flex justify-between text-sm font-semibold bg-white border-t border-gray-200">
                  <span className="text-gray-800">💵 Efectivo esperado en caja</span>
                  <span className="font-mono text-gray-900">{formatCOP(cashBreakdown.cashExpected)}</span>
                </div>
              </div>

              {/* Conteo físico */}
              <div>
                <label className="block text-xs text-gray-500 mb-1">Conteo físico de billetes y monedas</label>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  required
                  value={counted}
                  onChange={e => setCounted(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
                  placeholder="Ingresa el dinero físico contado"
                />
              </div>

              {/* Diferencia */}
              {diff !== null && (
                <div className={`rounded-xl px-4 py-3 text-sm font-medium ${
                  diff === 0
                    ? 'bg-emerald-50 text-emerald-700'
                    : diff > 0
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-red-50 text-red-600'
                }`}>
                  {diff === 0
                    ? '✓ Cuadre perfecto'
                    : diff > 0
                    ? `↑ Sobrante: ${formatCOP(diff)}`
                    : `↓ Faltante: ${formatCOP(Math.abs(diff))}`}
                </div>
              )}

              {/* Notas */}
              <div>
                <label className="block text-xs text-gray-500 mb-1">
                  {needsNotes
                    ? <>Notas de diferencia <span className="text-red-500">*</span></>
                    : 'Notas de cierre (opcional)'}
                </label>
                <textarea
                  name="closing_notes"
                  rows={2}
                  required={needsNotes}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
                  placeholder={needsNotes ? 'Explica la diferencia encontrada…' : 'Observaciones del cierre…'}
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="submit"
                  disabled={pending || counted === ''}
                  className="flex-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-medium py-2 rounded-lg text-sm transition-colors"
                >
                  {pending ? 'Cerrando…' : 'Cerrar caja'}
                </button>
                <button
                  type="button"
                  onClick={() => { setOpen(false); setCounted('') }}
                  className="flex-1 border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium py-2 rounded-lg text-sm transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
