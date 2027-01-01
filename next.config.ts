import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./i18n/request.ts')

const isDev = process.env.NODE_ENV !== 'production'

// Report-Only first: violations show in the browser console without blocking anything.
// Promote to Content-Security-Policy once the console stays clean on the main flows.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://sdk.mercadopago.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: https://drive.google.com https://*.googleusercontent.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.mercadopago.com",
  "frame-src https://drive.google.com https://*.mercadopago.com https://*.mercadolibre.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ')

// Pages and APIs reached through a secret token in the URL
const TOKEN_PATHS = ['findings/respond', 'quotation/respond', 'api/findings/respond', 'api/quotation/respond']
const tokenSource = TOKEN_PATHS.map(p => `/${p}`)

const nextConfig: NextConfig = {
  turbopack: {},
  experimental: {
    serverActions: {
      bodySizeLimit: '20mb',
    },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Strict-Transport-Security', value: 'max-age=15552000' },
          { key: 'Content-Security-Policy-Report-Only', value: csp },
        ],
      },
      {
        // Everything except token routes, which get a stricter policy below
        source: `/((?!${TOKEN_PATHS.join('|')}).*)`,
        headers: [{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }],
      },
      ...tokenSource.flatMap(source => [
        {
          source: `${source}/:path*`,
          headers: [
            { key: 'Referrer-Policy', value: 'no-referrer' },
            { key: 'Cache-Control', value: 'no-store' },
          ],
        },
        {
          source,
          headers: [
            { key: 'Referrer-Policy', value: 'no-referrer' },
            { key: 'Cache-Control', value: 'no-store' },
          ],
        },
      ]),
    ]
  },
};

export default withNextIntl(nextConfig);
