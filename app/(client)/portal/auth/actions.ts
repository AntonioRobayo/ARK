'use server'

import { createPortalClient } from '@/lib/supabase/portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { rateLimit } from '@/lib/rate-limit'
import { getSiteUrl } from '@/lib/siteUrl'
import { sendPortalOtpEmail } from '@/lib/email'
import { createHmac, randomInt, timingSafeEqual } from 'crypto'

const OTP_TTL_MS = 10 * 60 * 1000
const OTP_MAX_ATTEMPTS = 5

function hashOtp(email: string, code: string) {
  return createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '')
    .update(`${email}:${code}`)
    .digest('hex')
}

async function issueOtp(email: string): Promise<boolean> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const admin = createAdminClient()
  const { error } = await admin.from('portal_email_otp').upsert({
    email,
    code_hash: hashOtp(email, code),
    expires_at: new Date(Date.now() + OTP_TTL_MS).toISOString(),
    attempts: 0,
  })
  if (error) return false
  try {
    await sendPortalOtpEmail({ to: email, code })
  } catch {
    return false
  }
  return true
}

/** Validates and consumes the code. Returns an error message, or null when valid. */
async function consumeOtp(email: string, code: string): Promise<string | null> {
  const admin = createAdminClient()
  const { data: row } = await admin
    .from('portal_email_otp')
    .select('code_hash, expires_at, attempts')
    .eq('email', email)
    .maybeSingle()

  const invalid = 'Código incorrecto o vencido. Vuelve a solicitarlo cambiando el correo.'
  if (!row || new Date(row.expires_at).getTime() < Date.now() || row.attempts >= OTP_MAX_ATTEMPTS) {
    await admin.from('portal_email_otp').delete().eq('email', email)
    return invalid
  }

  const expected = Buffer.from(row.code_hash)
  const given = Buffer.from(hashOtp(email, code))
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    await admin.from('portal_email_otp').update({ attempts: row.attempts + 1 }).eq('email', email)
    return invalid
  }

  await admin.from('portal_email_otp').delete().eq('email', email)
  return null
}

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

    const { data: userExists } = await admin.rpc('portal_auth_user_exists', { p_email: email })
    if (userExists) return { step: 'login', email, error: null }

    if (!await rateLimit(`portal-otp:${email}`, 3, 15 * 60 * 1000)) {
      return { step: 'email', email, error: 'Ya enviamos un código a este correo. Revisa tu bandeja o espera 15 minutos.' }
    }
    if (!await issueOtp(email)) {
      return { step: 'email', email, error: 'No pudimos enviar el código. Intenta de nuevo en unos minutos.' }
    }

    return { step: 'signup', email, error: null }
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

    const code = ((formData.get('code') as string) || '').trim()
    if (!/^\d{6}$/.test(code)) {
      return { step: 'signup', email, error: 'Ingresa el código de 6 dígitos que enviamos a tu correo.' }
    }

    const otpError = await consumeOtp(email, code)
    if (otpError) return { step: 'signup', email, error: otpError }

    // The mailbox is proven by the code above, so the address can be marked confirmed.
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
        error: 'No se pudo crear la cuenta. Vuelve a solicitar el código e intenta de nuevo.',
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
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${getSiteUrl() || 'http://localhost:3000'}/portal/auth/callback`,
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
