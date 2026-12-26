/**
 * Returns the app's canonical base URL, resolved at server runtime.
 * NEXT_PUBLIC_SITE_URL pins a custom domain. In production, VERCEL_URL is skipped:
 * it is the per-deployment URL, which sits behind Vercel Authentication.
 */
export function getSiteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, '')
  if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
  return process.env.NEXT_PUBLIC_APP_URL ?? ''
}
