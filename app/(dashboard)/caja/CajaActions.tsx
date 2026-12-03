'use client'

import { useState, useTransition, useRef } from 'react'
import { openCashSession, closeCashSession, addCashMovement } from './actions'

function formatCOP(cents: number) {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(cents / 100)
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
                <label className="block text-xs text-gray-500 mb-1">Monto de apertura</label>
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
export function AddMovementButton({ sessionId, registerName }: { sessionId: string; registerName: string }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await addCashMovement(fd)
      formRef.current?.reset()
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
              <div>
                <label className="block text-xs text-gray-500 mb-1">Tipo</label>
                <select
                  name="movement_type"
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400 bg-white"
                >
                  <option value="income">↓ Ingreso (entrada de efectivo)</option>
                  <option value="withdrawal">↑ Retiro (salida de efectivo)</option>
                </select>
              </div>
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
              <div>
                <label className="block text-xs text-gray-500 mb-1">Concepto</label>
                <input
                  name="concept"
                  type="text"
                  required
                  maxLength={200}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
                  placeholder="Pago OT #123, pago de servicios, etc."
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

// ─── Close Session Modal ──────────────────────────────────────────────────────
export function CloseSessionButton({
  sessionId,
  registerName,
  expectedAmount,
}: {
  sessionId: string
  registerName: string
  expectedAmount: number
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [counted, setCounted] = useState('')
  const diff = counted !== '' ? Math.round(parseFloat(counted) * 100) - expectedAmount : null
  const needsNotes = diff !== null && diff !== 0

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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm">
            <div className="px-6 py-5 border-b border-gray-100">
              <h2 className="font-semibold text-gray-900">Cerrar caja</h2>
              <p className="text-sm text-gray-400 mt-0.5">{registerName}</p>
            </div>
            <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
              <input type="hidden" name="session_id" value={sessionId} />
              <input type="hidden" name="closing_counted" value={counted} />

              <div className="bg-gray-50 rounded-xl px-4 py-3 text-sm">
                <div className="flex justify-between text-gray-500">
                  <span>Monto esperado en caja</span>
                  <span className="font-semibold text-gray-800">{formatCOP(expectedAmount)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-500 mb-1">Conteo físico de billetes</label>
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

              {needsNotes && (
                <div>
                  <label className="block text-xs text-gray-500 mb-1">
                    Notas de diferencia <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    name="closing_notes"
                    rows={2}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
                    placeholder="Explica la diferencia encontrada…"
                  />
                </div>
              )}

              {!needsNotes && (
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Notas de cierre (opcional)</label>
                  <textarea
                    name="closing_notes"
                    rows={2}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
                    placeholder="Observaciones del cierre…"
                  />
                </div>
              )}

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
