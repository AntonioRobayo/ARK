import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

// Portal uses a dedicated cookie prefix ("sb-portal-*") so its session is
// isolated from the dashboard session — an admin can be logged in to both
// simultaneously, and logging out of the portal doesn't affect the dashboard.
export async function createPortalClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: { name: 'sb-portal' },
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Server Component — cookies set by middleware
          }
        },
      },
    }
  )
}
