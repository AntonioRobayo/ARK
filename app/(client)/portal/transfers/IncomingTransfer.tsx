'use client'

import { useActionState } from 'react'
import { respondTransfer } from './actions'

export function IncomingTransfer({
  id,
  fromEmail,
  vehicle,
}: {
  id: string
  fromEmail: string
  vehicle: string
}) {
  const [state, action, pending] = useActionState(respondTransfer.bind(null, id), { error: null })

  return (
    <div className="rounded-2xl border-2 border-orange-300 bg-orange-50 p-4 mb-4">
      <p className="text-sm font-semibold text-gray-900">Te quieren traspasar {vehicle}</p>
      <p className="text-xs text-gray-600 mt-1 break-words">
        De {fromEmail}. Si aceptas, verás el historial del vehículo.
      </p>
      <form action={action} className="flex gap-2 mt-3">
        <button name="decision" value="accept" disabled={pending} className="flex-1 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: '#FF7316' }}>
          Aceptar
        </button>
        <button name="decision" value="reject" disabled={pending} className="flex-1 py-2 rounded-xl text-sm font-semibold text-gray-700 border border-gray-300 bg-white disabled:opacity-60">
          Rechazar
        </button>
      </form>
      {state.error && <p className="text-sm text-red-600 mt-2" role="alert">{state.error}</p>}
    </div>
  )
}
