import { createPortalClient } from '@/lib/supabase/portal'
import { ResetPasswordForm } from './ResetPasswordForm'

export default async function PortalResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { error } = await searchParams
  const supabase = await createPortalClient()
  const { data: { user } } = await supabase.auth.getUser()

  return (
    <div className="max-w-sm mx-auto bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
      {error || !user ? (
        <div className="text-center space-y-3">
          <h1 className="text-lg font-semibold text-gray-800">El enlace no es válido</h1>
          <p className="text-sm text-gray-500">
            Puede que haya expirado o que lo hayas abierto en un navegador distinto al que usaste
            para pedirlo. Solicita uno nuevo y ábrelo en este mismo navegador.
          </p>
          <a href="/portal/auth" className="text-sm text-blue-600 hover:underline">
            Volver al ingreso
          </a>
        </div>
      ) : (
        <ResetPasswordForm email={user.email ?? ''} />
      )}
    </div>
  )
}
