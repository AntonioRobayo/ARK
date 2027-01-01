import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'

/**
 * Llamar al inicio de TODA Server Action de /superadmin.
 * El layout protege las páginas, pero las Server Actions son endpoints propios:
 * se pueden invocar sin pasar por el layout, así que cada una debe verificar que el
 * usuario con sesión sea administrador de plataforma.
 */
export async function requirePlatformAdmin(): Promise<{ userId: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const { data: profile } = await createAdminClient()
    .from('user_profile')
    .select('is_platform_admin')
    .eq('id', user.id)
    .single()

  if (!profile?.is_platform_admin) redirect('/dashboard')
  return { userId: user.id }
}
