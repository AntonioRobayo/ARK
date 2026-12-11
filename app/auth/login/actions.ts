'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { randomUUID } from 'crypto'
import { rateLimit } from '@/lib/rate-limit'

export async function login(formData: FormData) {
  const headerStore = await headers()
  const ip = headerStore.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  if (!await rateLimit(`login:${ip}`, 10, 15 * 60 * 1000)) {
    redirect('/auth/login?error=' + encodeURIComponent('Demasiados intentos. Espera 15 minutos.'))
  }

  const supabase = await createClient()

  const { data, error } = await supabase.auth.signInWithPassword({
    email: formData.get('email') as string,
    password: formData.get('password') as string,
  })

  if (error) {
    redirect(`/auth/login?error=${encodeURIComponent(error.message)}`)
  }

  const userId = data.user?.id
  if (userId) {
    const sessionToken = randomUUID()
    const admin = createAdminClient()
    await admin
      .from('user_profile')
      .update({ active_session_token: sessionToken })
      .eq('id', userId)

    const cookieStore = await cookies()
    cookieStore.set('ark_session_token', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30, // 30 días
    })
  }

  redirect('/dashboard')
}

export async function logout() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (user) {
    const admin = createAdminClient()
    await admin
      .from('user_profile')
      .update({ active_session_token: null })
      .eq('id', user.id)
  }

  await supabase.auth.signOut()

  const cookieStore = await cookies()
  cookieStore.delete('ark_session_token')

  redirect('/auth/login')
}
