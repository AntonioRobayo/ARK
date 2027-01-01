'use client'

import { useActionState } from 'react'
import { portalAuthAction, sendPasswordResetLink, type PortalAuthState } from './actions'

const initialState: PortalAuthState = { step: 'email', email: '', error: null }

export default function PortalAuthPage() {
  const [state, formAction, isPending] = useActionState(portalAuthAction, initialState)

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
        {/* Logo / branding */}
        <div className="mb-8 text-center">
          <span className="text-2xl font-bold tracking-tight text-gray-900">ARK Workshop</span>
          <p className="mt-1 text-sm text-gray-500">Portal de clientes</p>
        </div>

        {state.step === 'email' && (
          <EmailStep formAction={formAction} isPending={isPending} error={state.error} />
        )}

        {state.step === 'login' && (
          <LoginStep
            formAction={formAction}
            isPending={isPending}
            email={state.email}
            error={state.error}
          />
        )}

        {state.step === 'signup' && (
          <SignupStep
            formAction={formAction}
            isPending={isPending}
            email={state.email}
            error={state.error}
          />
        )}
      </div>
    </div>
  )
}

// ─── Step A — email ───────────────────────────────────────────────────────────

function EmailStep({
  formAction,
  isPending,
  error,
}: {
  formAction: (payload: FormData) => void
  isPending: boolean
  error: string | null
}) {
  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="step" value="email" />

      <div>
        <h2 className="text-lg font-semibold text-gray-800 mb-1">Ingresa tu correo</h2>
        <p className="text-sm text-gray-500">
          Accede al historial de tu vehículo y alertas de documentos.
        </p>
      </div>

      <div className="space-y-1">
        <label htmlFor="email" className="text-sm font-medium text-gray-700">
          Correo electrónico
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="tu@correo.com"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm
                     focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                     placeholder:text-gray-400"
        />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-lg bg-blue-600 text-white py-2.5 text-sm font-medium
                   hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {isPending ? 'Verificando…' : 'Continuar'}
      </button>
    </form>
  )
}

// ─── Step B — login ───────────────────────────────────────────────────────────

function LoginStep({
  formAction,
  isPending,
  email,
  error,
}: {
  formAction: (payload: FormData) => void
  isPending: boolean
  email: string
  error: string | null
}) {
  return (
    <div className="space-y-5">
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="step" value="login" />
      <input type="hidden" name="email" value={email} />

      <div>
        <h2 className="text-lg font-semibold text-gray-800 mb-1">Bienvenido de vuelta</h2>
        <p className="text-sm text-gray-500 truncate">
          Ingresando como <span className="font-medium text-gray-700">{email}</span>
        </p>
        <a
          href="/portal/auth"
          className="text-xs text-blue-600 hover:underline mt-0.5 inline-block"
        >
          ← Cambiar correo
        </a>
      </div>

      <div className="space-y-1">
        <label htmlFor="password" className="text-sm font-medium text-gray-700">
          Contraseña
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          placeholder="••••••••"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm
                     focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                     placeholder:text-gray-400"
        />
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-lg bg-blue-600 text-white py-2.5 text-sm font-medium
                   hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {isPending ? 'Ingresando…' : 'Ingresar'}
      </button>

    </form>
    <ForgotPasswordLink email={email} />
    </div>
  )
}

// ─── Step C — signup ──────────────────────────────────────────────────────────

function SignupStep({
  formAction,
  isPending,
  email,
  error,
}: {
  formAction: (payload: FormData) => void
  isPending: boolean
  email: string
  error: string | null
}) {
  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="step" value="signup" />
      <input type="hidden" name="email" value={email} />

      <div>
        <h2 className="text-lg font-semibold text-gray-800 mb-1">Crea tu acceso</h2>
        <p className="text-sm text-gray-500 truncate">
          Primera vez con{' '}
          <span className="font-medium text-gray-700">{email}</span>
        </p>
        <a
          href="/portal/auth"
          className="text-xs text-blue-600 hover:underline mt-0.5 inline-block"
        >
          ← Cambiar correo
        </a>
      </div>

      <div className="space-y-1">
        <label htmlFor="code" className="text-sm font-medium text-gray-700">
          Código de verificación
        </label>
        <input
          id="code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
          placeholder="6 dígitos"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm tracking-widest
                     focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                     placeholder:text-gray-400 placeholder:tracking-normal"
        />
        <p className="text-xs text-gray-500">
          Te enviamos un código a tu correo. Vence en 10 minutos.
        </p>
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
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm
                     focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                     placeholder:text-gray-400"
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
          placeholder="Repite la contraseña"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm
                     focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                     placeholder:text-gray-400"
        />
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-lg bg-blue-600 text-white py-2.5 text-sm font-medium
                   hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {isPending ? 'Creando cuenta…' : 'Crear cuenta'}
      </button>
    </form>
  )
}

// ─── Forgot password inline form ──────────────────────────────────────────────

function ForgotPasswordLink({ email }: { email: string }) {
  const [state, formAction, isPending] = useActionState(sendPasswordResetLink, {
    sent: false,
    error: null,
  })

  if (state.sent) {
    return (
      <p className="text-xs text-center text-green-700 bg-green-50 rounded-lg px-3 py-2 border border-green-200">
        Revisa tu correo — te enviamos un enlace para restablecer tu contraseña.
      </p>
    )
  }

  return (
    <form action={formAction} className="text-center">
      <input type="hidden" name="email" value={email} />
      <button
        type="submit"
        disabled={isPending}
        className="text-xs text-gray-500 hover:text-blue-600 hover:underline disabled:opacity-50 transition-colors"
      >
        {isPending ? 'Enviando…' : '¿Olvidaste tu contraseña?'}
      </button>
      {state.error && <p className="mt-1 text-xs text-red-600">{state.error}</p>}
    </form>
  )
}
