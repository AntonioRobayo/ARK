'use server'

import { redirect } from 'next/navigation'
import { createPortalClient } from '@/lib/supabase/portal'

export async function updatePortalPassword(
  _prevState: { error: string | null },
  formData: FormData,
): Promise<{ error: string | null }> {
  const password = (formData.get('password') as string) || ''
  const confirm  = (formData.get('password_confirm') as string) || ''

  if (password.length < 8) return { error: 'La contraseña debe tener al menos 8 caracteres.' }
  if (password !== confirm) return { error: 'Las contraseñas no coinciden.' }

  const supabase = await createPortalClient()
  const { error } = await supabase.auth.updateUser({ password })
  if (error) return { error: 'No pudimos cambiar la contraseña. Pide un enlace nuevo e intenta otra vez.' }

  redirect('/portal')
}
