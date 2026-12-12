'use server'

import { createPortalClient } from '@/lib/supabase/portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { rateLimit } from '@/lib/rate-limit'

export type PortalAuthState = {
  step: 'email' | 'login' | 'signup'
  email: string
  error: string | null
}

export async function portalLogout() {
  const supabase = await createPortalClient()
  await supabase.auth.signOut()
  redirect('/portal/auth')
}

// ─── Main multi-step auth action ─────────────────────────────────────────────

export async function portalAuthAction(
  prevState: PortalAuthState,
  formData: FormData,
): Promise<PortalAuthState> {
  const step  = (formData.get('step') as string) || 'email'
  const email = (formData.get('email') as string)?.trim().toLowerCase() || ''

  if (!await rateLimit(`portal:${email}`, 15, 15 * 60 * 1000)) {
    return { step: (step as PortalAuthState['step']), email, error: 'Demasiados intentos. Espera 15 minutos.' }
  }

  // ── Step A: check whether the user already has a Supabase account ──────────
  if (step === 'email') {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { step: 'email', email, error: 'Ingresa un correo electrónico válido.' }
    }

    const admin = createAdminClient()

    // Block emails that don't exist in the customer table
    const { data: customerRows } = await admin
      .from('customer')
      .select('id')
      .eq('email', email)
      .is('deleted_at', null)
      .limit(1)

    if (!customerRows || customerRows.length === 0) {
      return {
        step: 'email',
        email,
        error: 'No encontramos una cuenta asociada a este correo. Contacta al taller para registrarte.',
      }
    }

    const { data: { users } } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 })
    const userExists = (users ?? []).some(u => u.email === email)

    return { step: userExists ? 'login' : 'signup', email, error: null }
  }

  // ── Step B: sign in with password ─────────────────────────────────────────
  if (step === 'login') {
    const password = (formData.get('password') as string) || ''
    if (!password) return { step: 'login', email, error: 'Ingresa tu contraseña.' }

    const supabase = await createPortalClient()
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })

    if (error || !data.user) {
      return { step: 'login', email, error: 'Contraseña incorrecta. Verifica e intenta de nuevo.' }
    }

    await linkCustomerToUser(data.user.id, email)
    redirect('/portal')
  }

  // ── Step C: create account (first time) ───────────────────────────────────
  if (step === 'signup') {
    const password = (formData.get('password') as string) || ''
    const confirm  = (formData.get('password_confirm') as string) || ''

    if (password.length < 8) {
      return { step: 'signup', email, error: 'La contraseña debe tener al menos 8 caracteres.' }
    }
    if (password !== confirm) {
      return { step: 'signup', email, error: 'Las contraseñas no coinciden.' }
    }

    // Admin create skips email confirmation
    const admin = createAdminClient()
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })

    if (createError || !created?.user) {
      return {
        step: 'signup',
        email,
        error: createError?.message ?? 'No se pudo crear la cuenta. Intenta de nuevo.',
      }
    }

    // Sign in immediately after creation
    const supabase = await createPortalClient()
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (signInError || !signInData.user) {
      // Account created but couldn't sign in automatically — send them to login
      return {
        step: 'login',
        email,
        error: 'Cuenta creada. Ingresa con tu nueva contraseña.',
      }
    }

    await linkCustomerToUser(signInData.user.id, email)
    redirect('/portal')
  }

  return prevState
}

// ─── Forgot password — sends a reset link ─────────────────────────────────────

export async function sendPasswordResetLink(
  _prevState: { sent: boolean; error: string | null },
  formData: FormData,
): Promise<{ sent: boolean; error: string | null }> {
  const email = (formData.get('email') as string)?.trim().toLowerCase()
  if (!email) return { sent: false, error: 'Ingresa tu correo.' }

  const supabase = await createPortalClient()
  const siteUrl  = process.env.NEXT_PUBLIC_SITE_URL
    ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/auth/callback?next=/portal/reset-password`,
  })

  if (error) return { sent: false, error: 'No pudimos enviar el correo. Intenta de nuevo.' }
  return { sent: true, error: null }
}

// ─── Internal helper ─────────────────────────────────────────────────────────

async function linkCustomerToUser(userId: string, email: string) {
  const admin = createAdminClient()
  await admin
    .from('customer')
    .update({ app_user_id: userId })
    .eq('email', email.toLowerCase())
    .is('app_user_id', null)
}
