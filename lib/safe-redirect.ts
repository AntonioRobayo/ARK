/**
 * Accepts only same-site paths whose pathname starts with one of the allowed prefixes.
 * Anything else (absolute URLs, protocol-relative "//host", backslashes, unknown paths) yields the fallback.
 */
export function safeInternalPath(
  raw: string | null | undefined,
  allowedPrefixes: string[],
  fallback: string,
): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return fallback
  if (/[\\\u0000-\u001f]/.test(raw)) return fallback

  let pathname: string
  try {
    pathname = new URL(raw, 'http://local.invalid').pathname
  } catch {
    return fallback
  }

  const allowed = allowedPrefixes.some(p => pathname === p || pathname.startsWith(`${p}/`))
  return allowed ? raw : fallback
}
