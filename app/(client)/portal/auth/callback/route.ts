import { NextRequest, NextResponse } from 'next/server'
import { createPortalClient } from '@/lib/supabase/portal'

// Separate from /auth/callback: the portal session and PKCE verifier live in "sb-portal" cookies.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code      = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')

  const supabase = await createPortalClient()

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(`${origin}/portal/reset-password`)
  }

  if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
    if (!error) return NextResponse.redirect(`${origin}/portal/reset-password`)
  }

  return NextResponse.redirect(`${origin}/portal/reset-password?error=link`)
}
