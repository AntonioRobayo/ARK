import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { OnboardingForm } from './OnboardingForm'

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ tenant_id?: string; error?: string }>
}) {
  const { tenant_id, error } = await searchParams

  if (!tenant_id) redirect('/auth/login')

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  // Obtener datos del tenant para mostrar el nombre del taller
  const { data: tenant } = await supabase
    .from('tenants')
    .select('name')
    .eq('id', tenant_id)
    .single()

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white tracking-tight">DA Workshop</h1>
          <p className="text-slate-400 mt-1 text-sm">Configuración inicial</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-gray-900">Bienvenido</h2>
            {tenant && (
              <p className="text-gray-500 text-sm mt-1">
                Estás activando el acceso a <span className="font-medium text-gray-700">{tenant.name}</span>
              </p>
            )}
          </div>

          <OnboardingForm
            tenantId={tenant_id}
            defaultFirstName={user.user_metadata?.first_name ?? ''}
            defaultLastName={user.user_metadata?.last_name ?? ''}
            email={user.email ?? ''}
            error={error}
          />
        </div>
      </div>
    </div>
  )
}
