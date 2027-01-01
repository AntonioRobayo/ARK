import { createAdminClient } from '@/lib/supabase/admin'
import {
  sendLicenseExpiryTodayEmail,
  sendLicenseExpiredEmail,
  sendLicenseExpiryWarningEmail,
  sendTrialExpiryWarningEmail,
} from '@/lib/email'
import { getSiteUrl } from '@/lib/siteUrl'
import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'

function isAuthorized(authHeader: string | null, secret: string | undefined) {
  if (!secret || !authHeader) return false
  const a = Buffer.from(authHeader)
  const b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    console.error('CRON_SECRET missing; refusing to run')
    return NextResponse.json({ error: 'Service unavailable' }, { status: 503 })
  }
  if (!isAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const adminClient = createAdminClient()
  const planUrl = `${getSiteUrl()}/settings/plan`

  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)

  function dayOffset(days: number) {
    const d = new Date(today)
    d.setUTCDate(d.getUTCDate() + days)
    return d.toISOString().slice(0, 10)
  }

  const todayStr      = dayOffset(0)
  const yesterdayStr  = dayOffset(-1)
  const in7Str        = dayOffset(7)
  const in3Str        = dayOffset(3)

  // ── Helper: get emails for a list of tenantIds ──────────────────────────────
  async function getEmailMap(tenantIds: string[]) {
    const { data: profiles } = await adminClient
      .from('user_profile')
      .select('id, tenant_id')
      .in('tenant_id', tenantIds)

    if (!profiles?.length) return { profiles: [], emailMap: new Map<string, string>() }

    const { data: { users } } = await adminClient.auth.admin.listUsers({ perPage: 1000 })
    const emailMap = new Map(users.map(u => [u.id, u.email ?? '']))
    return { profiles, emailMap }
  }

  let notified = 0

  // ── 1. Today / yesterday: expiry day + already expired ───────────────────────
  const windowStart = `${yesterdayStr}T00:00:00.000Z`
  const windowEnd   = `${todayStr}T23:59:59.999Z`

  const { data: expiringToday } = await adminClient
    .from('tenants')
    .select('id, name, plan_expires_at, license_plan!inner(name)')
    .gte('plan_expires_at', windowStart)
    .lte('plan_expires_at', windowEnd)
    .eq('is_active', true)

  if (expiringToday?.length) {
    const { profiles, emailMap } = await getEmailMap(expiringToday.map(t => t.id))
    for (const tenant of expiringToday) {
      const expiresStr = new Date(tenant.plan_expires_at as string).toISOString().slice(0, 10)
      const lp = tenant.license_plan as unknown as { name: string } | { name: string }[] | null
      const planName = (Array.isArray(lp) ? lp[0]?.name : lp?.name) ?? 'Plan ARK'
      for (const profile of profiles.filter(p => p.tenant_id === tenant.id)) {
        const email = emailMap.get(profile.id)
        if (!email) continue
        try {
          if (expiresStr === todayStr) {
            await sendLicenseExpiryTodayEmail({ to: email, workshopName: tenant.name, planName })
          } else {
            await sendLicenseExpiredEmail({ to: email, workshopName: tenant.name, planName })
          }
          notified++
        } catch {
          console.error(`Failed to send expiry email to ${email}`)
        }
      }
    }
  }

  // ── 2. 7-day advance warning (paid plans, is_active = true) ──────────────────
  const { data: expiring7 } = await adminClient
    .from('tenants')
    .select('id, name, plan_expires_at, license_plan!inner(name)')
    .gte('plan_expires_at', `${in7Str}T00:00:00.000Z`)
    .lte('plan_expires_at', `${in7Str}T23:59:59.999Z`)
    .eq('is_active', true)

  if (expiring7?.length) {
    const { profiles, emailMap } = await getEmailMap(expiring7.map(t => t.id))
    for (const tenant of expiring7) {
      const lp = tenant.license_plan as unknown as { name: string } | { name: string }[] | null
      const planName = (Array.isArray(lp) ? lp[0]?.name : lp?.name) ?? 'Plan ARK'
      for (const profile of profiles.filter(p => p.tenant_id === tenant.id)) {
        const email = emailMap.get(profile.id)
        if (!email) continue
        try {
          await sendLicenseExpiryWarningEmail({ to: email, workshopName: tenant.name, planName, daysLeft: 7, renewUrl: planUrl })
          notified++
        } catch {
          console.error(`Failed to send 7-day warning to ${email}`)
        }
      }
    }
  }

  // ── 3. Trial 3-day warning (plan = 'trial', is_active = false) ───────────────
  const { data: expiringTrial } = await adminClient
    .from('tenants')
    .select('id, name, plan, plan_expires_at')
    .gte('plan_expires_at', `${in3Str}T00:00:00.000Z`)
    .lte('plan_expires_at', `${in3Str}T23:59:59.999Z`)
    .eq('plan', 'trial')
    .eq('is_active', false)

  if (expiringTrial?.length) {
    const { profiles, emailMap } = await getEmailMap(expiringTrial.map(t => t.id))
    for (const tenant of expiringTrial) {
      for (const profile of profiles.filter(p => p.tenant_id === tenant.id)) {
        const email = emailMap.get(profile.id)
        if (!email) continue
        try {
          await sendTrialExpiryWarningEmail({
            to: email,
            workshopName: tenant.name,
            trialEndsAt: tenant.plan_expires_at as string,
            upgradeUrl: planUrl,
          })
          notified++
        } catch {
          console.error(`Failed to send trial warning to ${email}`)
        }
      }
    }
  }

  return NextResponse.json({ notified })
}
