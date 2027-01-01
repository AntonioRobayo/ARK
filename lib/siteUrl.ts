/**
 * Returns the app's canonical base URL, resolved at server runtime.
 * NEXT_PUBLIC_SITE_URL pins a custom domain. In production, VERCEL_URL is skipped:
 * it is the per-deployment URL, which sits behind Vercel Authentication.
 */
export function getSiteUrl(): string {
  return (
    normalizeOrigin(process.env.NEXT_PUBLIC_SITE_URL) ||
    (process.env.VERCEL_ENV === 'production'
      ? normalizeOrigin(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? ''}`)
      : '') ||
    normalizeOrigin(process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
    normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL)
  )
}

/** Keeps only a well-formed origin (no path/query); in production it must be https. */
function normalizeOrigin(value: string | undefined): string {
  if (!value) return ''
  try {
    const url = new URL(value)
    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal)) return ''
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') return ''
    return url.origin
  } catch {
    return ''
  }
}
