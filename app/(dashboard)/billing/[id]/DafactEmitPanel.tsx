'use client'

import { useRef, useState, useTransition } from 'react'
import { emitToDafact } from './actions'

interface InvoiceLine {
  id: string
  description: string
  quantity: number
  unit_price: number
  subtotal: number
}

interface Props {
  invoiceId: string
  lines: InvoiceLine[]
}

export function DafactEmitPanel({ invoiceId, lines }: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set(lines.map(l => l.id)))
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)

  const allChecked = selected.size === lines.length
  const someChecked = selected.size > 0 && !allChecked

  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(lines.map(l => l.id)))
  }

  function toggleLine(id: string) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (selected.size === 0) {
      setError('Selecciona al menos un ítem')
      return
    }
    const fd = new FormData()
    fd.append('invoice_id', invoiceId)
    selected.forEach(id => fd.append('line_ids', id))

    startTransition(async () => {
      const result = await emitToDafact(fd)
      if (result?.error) setError(result.error)
    })
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3">Emitir a DIAN</p>

      <form ref={formRef} onSubmit={handleSubmit} className="space-y-2">
        {/* Select all */}
        <label className="flex items-center gap-2.5 py-1.5 cursor-pointer border-b border-gray-100 pb-2 mb-1">
          <input
            type="checkbox"
            checked={allChecked}
            ref={el => { if (el) el.indeterminate = someChecked }}
            onChange={toggleAll}
            className="w-4 h-4 rounded accent-emerald-600"
          />
          <span className="text-xs font-semibold text-gray-600">Seleccionar todos</span>
        </label>

        {/* Line items */}
        {lines.map(line => (
          <label key={line.id} className="flex items-start gap-2.5 cursor-pointer hover:bg-gray-50 rounded px-1 py-1">
            <input
              type="checkbox"
              checked={selected.has(line.id)}
              onChange={() => toggleLine(line.id)}
              className="w-4 h-4 mt-0.5 rounded accent-emerald-600 flex-shrink-0"
            />
            <div className="flex-1 min-w-0">
              <p className="text-xs text-gray-700 leading-snug truncate">{line.description}</p>
              <p className="text-xs text-gray-400">{line.quantity} × ${Number(line.unit_price).toLocaleString('es-CO')}</p>
            </div>
          </label>
        ))}

        {error && (
          <p className="text-xs text-red-500 pt-1">{error}</p>
        )}

        <button
          type="submit"
          disabled={isPending || selected.size === 0}
          className="w-full mt-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium py-2 rounded-lg text-sm transition-colors flex items-center justify-center gap-2"
        >
          {isPending ? (
            <>
              <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
              </svg>
              Enviando a DIAN...
            </>
          ) : (
            <>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                <polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
              Emitir {selected.size} ítem{selected.size !== 1 ? 's' : ''} a DIAN
            </>
          )}
        </button>
      </form>
    </div>
  )
}
