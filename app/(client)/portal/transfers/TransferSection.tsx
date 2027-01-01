'use client'

import { useActionState } from 'react'
import { startTransfer, cancelTransfer } from './actions'

export function TransferSection({
  vehicleId,
  pendingTransfer,
}: {
  vehicleId: string
  pendingTransfer: { id: string; to_email: string } | null
}) {
  const [state, action, pending] = useActionState(startTransfer.bind(null, vehicleId), { error: null })

  if (pendingTransfer) {
    return (
      <div className="mt-8 rounded-2xl border border-orange-200 bg-orange-50 p-5">
        <p className="text-sm font-semibold text-orange-800">Traspaso pendiente</p>
        <p className="text-sm text-orange-700 mt-1 break-words">
          Esperando que {pendingTransfer.to_email} lo acepte.
        </p>
        <form action={cancelTransfer.bind(null, pendingTransfer.id)} className="mt-3">
          <button type="submit" className="text-sm font-medium text-red-600">Cancelar traspaso</button>
        </form>
      </div>
    )
  }

  return (
    <details className="mt-8 rounded-2xl border border-gray-200 bg-white p-5">
      <summary className="text-sm font-semibold text-gray-700 cursor-pointer">¿Vendiste este vehículo?</summary>
      <p className="text-xs text-gray-500 mt-3 mb-3">
        Pasa el historial al nuevo dueño. Recibirá lo hecho en talleres y lo que anotaste, sin costos ni notas.
        Cuando lo acepte, dejarás de ver este vehículo.
      </p>
      <form
        action={action}
        onSubmit={(e) => {
          if (!confirm('Cuando el nuevo dueño acepte, dejarás de ver este vehículo. ¿Continuar?')) e.preventDefault()
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          name="email"
          type="email"
          required
          aria-label="Correo del nuevo dueño"
          placeholder="Correo del nuevo dueño"
          className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
        />
        <button type="submit" disabled={pending} className="px-4 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: '#FF7316' }}>
          {pending ? 'Enviando…' : 'Traspasar'}
        </button>
      </form>
      {state.error && <p className="text-sm text-red-600 mt-2" role="alert">{state.error}</p>}
    </details>
  )
}
