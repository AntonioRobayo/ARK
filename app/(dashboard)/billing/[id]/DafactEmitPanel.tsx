'use client'

import { useState, useTransition } from 'react'
import { emitToDafact } from './actions'

export function DafactEmitPanel({ invoiceId }: { invoiceId: string }) {
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    const formData = new FormData()
    formData.set('invoice_id', invoiceId)

    startTransition(async () => {
      const result = await emitToDafact(formData)
      if (result?.error) setError(result.error)
    })
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-gray-500">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
        <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Emitir a DIAN</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        <p className="text-xs text-gray-500 mb-2">Se emite la factura completa.</p>

        {error && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded px-2 py-1.5">{error}</p>
        )}

        <button
          type="submit"
          disabled={isPending}
          className="w-full mt-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium py-2 rounded-lg text-sm transition-colors"
        >
          {isPending ? 'Emitiendo...' : 'Emitir factura electrónica'}
        </button>
      </form>
    </div>
  )
}
