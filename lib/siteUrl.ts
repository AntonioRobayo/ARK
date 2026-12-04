/**
 * Returns the app's canonical base URL, resolved at server runtime.
 * Priority: NEXT_PUBLIC_SITE_URL → VERCEL_URL (auto-injected by Vercel) → NEXT_PUBLIC_APP_URL → ''
 *
 * NEXT_PUBLIC_SITE_URL takes precedence so you can pin a custom domain in Vercel env vars.
 * VERCEL_URL is automatic on all Vercel deployments (preview and production).
 */
export function getSiteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
  return process.env.NEXT_PUBLIC_APP_URL ?? ''
}
