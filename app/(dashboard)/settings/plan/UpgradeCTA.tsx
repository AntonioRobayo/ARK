'use client'

import { useState } from 'react'

export function UpgradeCTA({ workshopName }: { workshopName: string }) {
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState<string | null>(null)

  async function handleUpgrade() {
    setError(null)
    setLoading(true)
    try {
      const res  = await fetch('/api/suscripciones/token-org')
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Error al preparar el pago')
      window.location.href = `/planes?token=${encodeURIComponent(json.token)}`
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error inesperado')
      setLoading(false)
    }
  }

  return (
    <div className="bg-gray-50 border border-gray-200 rounded-2xl px-6 py-5">
      <p className="text-sm font-semibold text-gray-800 mb-1">¿Quieres cambiar de plan?</p>
      <p className="text-sm text-gray-500 mb-4">
        Elige un plan y paga directamente con tu tarjeta. El cambio se aplica de inmediato.
      </p>
      {error && <p className="text-xs text-red-600 mb-3">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={handleUpgrade}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white transition-colors disabled:opacity-50"
          style={{ backgroundColor: '#FF7316' }}
        >
          {loading ? 'Preparando…' : 'Ver planes y pagar'}
          {!loading && (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M5 12h14M12 5l7 7-7 7"/>
            </svg>
          )}
        </button>
        <a
          href={`mailto:soporte@devassetsconsulting.com?subject=${encodeURIComponent(`Planes ARK — ${workshopName}`)}`}
          className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-semibold text-gray-700 border border-gray-200 hover:border-gray-300 transition-colors"
        >
          Contactar soporte
        </a>
      </div>
    </div>
  )
}
