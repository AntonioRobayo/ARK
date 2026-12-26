'use client'

import { useActionState } from 'react'
import { updatePortalPassword } from './actions'

const inputClass =
  'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm ' +
  'focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent'

export function ResetPasswordForm({ email }: { email: string }) {
  const [state, formAction, isPending] = useActionState(updatePortalPassword, { error: null })

  return (
    <form action={formAction} className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-gray-800 mb-1">Nueva contraseña</h1>
        <p className="text-sm text-gray-500 truncate">{email}</p>
      </div>

      <div className="space-y-1">
        <label htmlFor="password" className="text-sm font-medium text-gray-700">
          Contraseña
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="Mínimo 8 caracteres"
          className={inputClass}
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="password_confirm" className="text-sm font-medium text-gray-700">
          Confirmar contraseña
        </label>
        <input
          id="password_confirm"
          name="password_confirm"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className={inputClass}
        />
      </div>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-lg bg-blue-600 text-white py-2.5 text-sm font-medium
                   hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {isPending ? 'Guardando…' : 'Guardar contraseña'}
      </button>
    </form>
  )
}
