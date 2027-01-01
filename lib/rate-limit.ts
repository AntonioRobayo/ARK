import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

// Shared Redis instance — one connection per module load (serverless-safe)
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
})

// Cache limiter instances so they aren't re-created on every request
const limiters = new Map<string, Ratelimit>()

function getLimiter(limit: number, windowMs: number): Ratelimit {
  const key = `${limit}:${windowMs}`
  if (!limiters.has(key)) {
    limiters.set(
      key,
      new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limit, `${Math.round(windowMs / 1000)}s`),
        prefix: 'ark',
        analytics: false,
      }),
    )
  }
  return limiters.get(key)!
}

/**
 * Returns true when the caller is within the allowed limit.
 * @param key     Identifier (e.g. `login:1.2.3.4` or `reset:user@email.com`)
 * @param limit   Max requests in the window
 * @param windowMs Window duration in milliseconds
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const { success } = await getLimiter(limit, windowMs).limit(key)
  return success
}

/**
 * Same as rateLimit, but allows the request when Upstash is unreachable.
 * Use it on content routes (uploads, token pages) where an outage of the limiter must not
 * take the feature down; auth routes keep the strict rateLimit, which throws on failure.
 */
export async function rateLimitOrAllow(key: string, limit: number, windowMs: number): Promise<boolean> {
  try {
    return await rateLimit(key, limit, windowMs)
  } catch (err) {
    console.error('[rate-limit] unavailable, allowing request', err)
    return true
  }
}

/** Client IP. Vercel sets x-real-ip / overwrites x-forwarded-for at its edge; do not trust them elsewhere. */
export function getClientIp(req: Request): string {
  return req.headers.get('x-real-ip')
    ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    ?? 'unknown'
}
