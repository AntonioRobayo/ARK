'use server'

import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { getSiteUrl } from '@/lib/siteUrl'
import { rateLimit } from '@/lib/rate-limit'

export async function requestPasswordReset(formData: FormData) {
  const email = (formData.get('email') as string)?.toLowerCase().trim()
  if (!await rateLimit(`reset:${email}`, 5, 60 * 60 * 1000)) {
    redirect('/auth/reset-password?error=' + encodeURIComponent('Demasiados intentos. Espera 1 hora.'))
  }

  const supabase = await createClient()

  const siteUrl = getSiteUrl()

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/auth/callback?next=/auth/update-password`,
  })

  if (error) {
    redirect('/auth/reset-password?error=' + encodeURIComponent(error.message))
  }

  redirect('/auth/reset-password?sent=1')
}
