import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'

// Routes that never need session-token check
const PUBLIC_PATHS = ['/auth/', '/api/', '/_next/', '/favicon', '/icon', '/manifest', '/sw']

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname.startsWith(p))
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (isPublicPath(pathname)) {
    return NextResponse.next()
  }

  // Build a Supabase client that can read the session from cookies
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value)
            response.cookies.set(name, value, options)
          })
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  // Not authenticated → let Next.js route handle it (page will redirect to /auth/login)
  if (!user) {
    return response
  }

  const cookieToken = request.cookies.get('ark_session_token')?.value

  // No session token cookie → new login hasn't set it yet, or old session before feature
  // We invalidate it to force a fresh login
  if (!cookieToken) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/auth/login'
    loginUrl.search = '?reason=session_required'
    const redirectRes = NextResponse.redirect(loginUrl)
    redirectRes.cookies.delete('ark_session_token')
    return redirectRes
  }

  // Validate token against DB using service role
  const { createClient } = await import('@supabase/supabase-js')
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )

  const { data: profile } = await admin
    .from('user_profile')
    .select('active_session_token')
    .eq('id', user.id)
    .single()

  // No profile row → user has no workspace yet; treat same as missing session
  if (!profile) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/auth/login'
    loginUrl.search = '?reason=session_required'
    const redirectRes = NextResponse.redirect(loginUrl)
    redirectRes.cookies.delete('ark_session_token')
    return redirectRes
  }

  if (profile.active_session_token !== cookieToken) {
    // Token mismatch → another device logged in; revoke server-side and clear cookies
    await admin.auth.admin.signOut(user.id, { scope: 'global' })
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/auth/login'
    loginUrl.search = '?reason=session_replaced'
    const redirectRes = NextResponse.redirect(loginUrl)
    // Clear Supabase auth cookies from the browser
    request.cookies.getAll()
      .filter(c => c.name.startsWith('sb-') && c.name.includes('-auth-token'))
      .forEach(c => redirectRes.cookies.delete(c.name))
    redirectRes.cookies.delete('ark_session_token')
    return redirectRes
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Match all paths except static files and Next.js internals
     */
    '/((?!_next/static|_next/image|favicon.ico|icon.png|manifest.webmanifest|sw.js).*)',
  ],
}
