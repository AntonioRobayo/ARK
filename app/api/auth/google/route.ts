import { NextResponse } from 'next/server'
import { getSiteUrl } from '@/lib/siteUrl'

export async function GET() {
  const base = getSiteUrl()
  return NextResponse.redirect(`${base}/settings/integrations`)
}
