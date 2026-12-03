'use client'

import { useState, useTransition } from 'react'
import { completeOnboarding } from './actions'

interface Props {
  tenantId: string
  defaultFirstName: string
  defaultLastName: string
  email: string
  error?: string
}

export function OnboardingForm({ tenantId, defaultFirstName, defaultLastName, email, error }: Props) {
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [isPending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!termsAccepted) return
    const fd = new FormData(e.currentTarget)
    startTransition(() => completeOnboarding(fd))
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <input type="hidden" name="tenant_id" value={tenantId} />

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
          <input
            name="first_name"
            type="text"
            required
            defaultValue={defaultFirstName}
            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500 focus:border-transparent"
            placeholder="Juan"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Apellido</label>
          <input
            name="last_name"
            type="text"
            defaultValue={defaultLastName}
            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-500 focus:border-transparent"
            placeholder="García"
          />
        </div>
      </div>

      <p className="text-xs text-gray-400">
        Correo registrado: <span className="font-medium">{email}</span>
      </p>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {decodeURIComponent(error)}
        </div>
      )}

      {/* Terms acceptance */}
      <label className="flex items-start gap-3 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={termsAccepted}
          onChange={e => setTermsAccepted(e.target.checked)}
          className="mt-0.5 w-4 h-4 rounded accent-slate-800 flex-shrink-0"
        />
        <span className="text-xs text-gray-600 leading-relaxed">
          He leído y acepto los{' '}
          <a href="/legal/terminos" target="_blank" rel="noopener noreferrer"
            className="text-slate-800 underline hover:text-slate-600">
            Términos de Uso
          </a>{' '}
          y la{' '}
          <a href="/legal/privacidad" target="_blank" rel="noopener noreferrer"
            className="text-slate-800 underline hover:text-slate-600">
            Política de Privacidad
          </a>{' '}
          de ARK Workshop, incluyendo el tratamiento de datos personales de mis clientes conforme a la Ley 1581 de 2012.
        </span>
      </label>

      <button
        type="submit"
        disabled={!termsAccepted || isPending}
        className="w-full bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium py-2.5 px-4 rounded-lg text-sm transition-colors"
      >
        {isPending ? 'Activando...' : 'Activar mi cuenta →'}
      </button>
    </form>
  )
}
