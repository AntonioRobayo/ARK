// Supabase Edge Function — vehicle-doc-alerts
// Runs daily via cron. Sends SOAT / tecnomecánica expiry alerts to customers
// whose documents expire in exactly 15 days, 7 days, or today (expired).
// Thresholds are checked as exact dates so a daily cron sends at most 3 alerts per document.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL     = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY      = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const RESEND_API_KEY   = Deno.env.get('RESEND_API_KEY')!
const FROM_NAME        = Deno.env.get('EMAIL_FROM_NAME')  ?? 'ARK Workshop'
const FROM_EMAIL       = Deno.env.get('EMAIL_FROM_EMAIL') ?? 'noreply@devassetsconsulting.com'
const SITE_URL         = Deno.env.get('NEXT_PUBLIC_SITE_URL') ?? ''

const FROM = `"${FROM_NAME}" <${FROM_EMAIL}>`

// ─── Date helpers ─────────────────────────────────────────────────────────────

function todayPlusDays(n: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const ALERT_DAYS = [0, 7, 15] // expiry exactly today, in 7 days, or in 15 days

// ─── License gate ─────────────────────────────────────────────────────────────
// Vehicles beyond the free one stay silent until the owner unlocks them.
// The rule lives in SQL (portal_unlocked_vehicles) so the portal and this job agree.

const unlockedCache = new Map<string, Set<string>>()

async function isUnlocked(
  admin: ReturnType<typeof createClient>,
  vehicleId: string,
  appUserId: string | null,
  email: string,
): Promise<boolean> {
  const key = `${appUserId ?? ''}|${email}`
  let set = unlockedCache.get(key)
  if (!set) {
    const { data } = await admin.rpc('portal_unlocked_vehicles', { p_user_id: appUserId, p_email: email })
    set = new Set(((data ?? []) as { vehicle_id: string }[]).map((row) => row.vehicle_id))
    unlockedCache.set(key, set)
  }
  return set.has(vehicleId)
}

// ─── Email send helper ────────────────────────────────────────────────────────

async function sendEmail(to: string, subject: string, html: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${RESEND_API_KEY}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify({ from: FROM, to: [to], subject, html }),
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Resend error ${res.status}: ${body}`)
  }
}

// ─── Email templates (inline — edge function can't import from /lib/email) ───

const LOGO_URL = 'https://rjcumppemoonwoolqmpz.supabase.co/storage/v1/object/public/assets/email/logo-ark-slogan.png'

function alertEmailHtml(opts: {
  title: string
  customerName: string
  vehiclePlate: string
  docLabel: string
  expiryDate: string
  daysLeft: number
}) {
  const { title, customerName, vehiclePlate, docLabel, expiryDate, daysLeft } = opts
  const isExpired = daysLeft <= 0
  const fmtDate = new Date(expiryDate).toLocaleDateString('es-CO', { day: '2-digit', month: 'long', year: 'numeric' })
  const alertColor   = isExpired ? '#FEF2F2'  : '#FFF7ED'
  const alertBorder  = isExpired ? '#FECACA'  : '#FED7AA'
  const alertText    = isExpired ? '#991B1B'  : '#92400E'
  const alertMessage = isExpired
    ? `La ${docLabel} de tu vehículo <strong>${vehiclePlate}</strong> venció el ${fmtDate}. Renuévalo a la brevedad.`
    : `La ${docLabel} de tu vehículo <strong>${vehiclePlate}</strong> vence el ${fmtDate} (en ${daysLeft} día${daysLeft !== 1 ? 's' : ''}). Te recomendamos renovarlo pronto.`

  const portalUrl = `${SITE_URL}/portal`

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#F3F4F6;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#F3F4F6;padding:40px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
        <tr><td style="background-color:#1F2937;border-radius:16px 16px 0 0;padding:28px 40px;text-align:center;">
          <img src="${LOGO_URL}" alt="ARK Workshop" width="200" style="display:block;margin:0 auto;height:auto;" />
        </td></tr>
      </table>
      <table width="100%" cellpadding="0" cellspacing="0"
        style="max-width:560px;background-color:#ffffff;border-radius:0 0 16px 16px;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr><td height="4" style="background-color:#FF7316;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:40px 40px 36px;">
          <h1 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#1F2937;">${title}</h1>
          <p style="margin:0 0 18px;font-size:15px;color:#4B5563;line-height:1.7;">
            Hola <strong style="color:#1F2937;">${customerName}</strong>,
          </p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
            style="background-color:${alertColor};border:1px solid ${alertBorder};border-radius:10px;margin-bottom:24px;">
            <tr><td style="padding:14px 20px;font-size:13px;color:${alertText};line-height:1.6;">${alertMessage}</td></tr>
          </table>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:8px;">
            <tr>
              <td align="center" bgcolor="#FF7316" style="border-radius:10px;">
                <a href="${portalUrl}" style="display:inline-block;padding:15px 36px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;background-color:#FF7316;">
                  Ver mis vehículos →
                </a>
              </td>
            </tr>
          </table>
          <p style="margin:0;font-size:12px;color:#9CA3AF;line-height:1.6;">
            Ingresa con el mismo correo al que llegó este mensaje.
          </p>
        </td></tr>
        <tr><td style="border-top:1px solid #F3F4F6;padding:22px 40px;background-color:#FAFAFA;border-radius:0 0 16px 16px;">
          <p style="margin:0 0 2px;font-size:13px;font-weight:700;color:#1F2937;">ARK Workshop</p>
          <p style="margin:0;font-size:11px;color:#9CA3AF;font-style:italic;">Todo tu taller. En un solo lugar.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`
}

// ─── Main handler ─────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  // Allow both cron invocations and manual POST for testing
  if (req.method !== 'POST' && req.method !== 'GET') {
    return new Response('Method not allowed', { status: 405 })
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false },
  })

  let soatSent = 0
  let tecnoSent = 0
  const errors: string[] = []
  unlockedCache.clear() // a warm instance must not reuse yesterday's licenses

  // Computed per request: a warm instance would otherwise keep yesterday's dates
  for (const alertDate of ALERT_DAYS.map(n => todayPlusDays(n))) {
    const daysLeft = Math.round(
      (new Date(alertDate).getTime() - new Date(todayPlusDays(0)).getTime()) / (1000 * 60 * 60 * 24)
    )

    // ── SOAT alerts ──────────────────────────────────────────────────────────
    const { data: soatVehicles } = await admin
      .from('vehicle')
      .select('id, plate, soat_expiry_date')
      .eq('soat_expiry_date', alertDate)

    for (const v of soatVehicles ?? []) {
      // Get all customers linked to this vehicle
      const { data: vcLinks } = await admin
        .from('vehicle_customer')
        .select('customer_id')
        .eq('vehicle_id', v.id)

      // Same owner can be a customer of several workshops: one email per address
      const notified = new Set<string>()
      for (const link of vcLinks ?? []) {
        const { data: customer } = await admin
          .from('customer')
          .select('first_name, last_name, email, app_user_id')
          .eq('id', link.customer_id)
          .is('deleted_at', null)
          .single()

        const email = customer?.email?.trim().toLowerCase()
        if (!customer || !email || notified.has(email)) continue
        notified.add(email)
        if (!(await isUnlocked(admin, v.id, customer.app_user_id, email))) continue

        try {
          const html = alertEmailHtml({
            title:        daysLeft <= 0 ? 'SOAT vencido' : 'SOAT próximo a vencer',
            customerName: `${customer.first_name} ${customer.last_name ?? ''}`.trim(),
            vehiclePlate: v.plate?.toUpperCase() ?? '',
            docLabel:     'SOAT',
            expiryDate:   v.soat_expiry_date,
            daysLeft,
          })
          const subject = daysLeft <= 0
            ? `⚠️ SOAT vencido — ${v.plate?.toUpperCase()}`
            : `⏰ SOAT vence en ${daysLeft} días — ${v.plate?.toUpperCase()}`
          await sendEmail(customer.email, subject, html)
          soatSent++
        } catch (err) {
          errors.push(`SOAT ${v.plate} → ${customer.email}: ${err}`)
        }
      }
    }

    // ── Tecnomecánica alerts ─────────────────────────────────────────────────
    const { data: tecnoVehicles } = await admin
      .from('vehicle')
      .select('id, plate, tecnomecanica_expiry_date')
      .eq('tecnomecanica_expiry_date', alertDate)

    for (const v of tecnoVehicles ?? []) {
      const { data: vcLinks } = await admin
        .from('vehicle_customer')
        .select('customer_id')
        .eq('vehicle_id', v.id)

      // Same owner can be a customer of several workshops: one email per address
      const notified = new Set<string>()
      for (const link of vcLinks ?? []) {
        const { data: customer } = await admin
          .from('customer')
          .select('first_name, last_name, email, app_user_id')
          .eq('id', link.customer_id)
          .is('deleted_at', null)
          .single()

        const email = customer?.email?.trim().toLowerCase()
        if (!customer || !email || notified.has(email)) continue
        notified.add(email)
        if (!(await isUnlocked(admin, v.id, customer.app_user_id, email))) continue

        try {
          const html = alertEmailHtml({
            title:        daysLeft <= 0 ? 'Tecnomecánica vencida' : 'Tecnomecánica próxima a vencer',
            customerName: `${customer.first_name} ${customer.last_name ?? ''}`.trim(),
            vehiclePlate: v.plate?.toUpperCase() ?? '',
            docLabel:     'tecnomecánica',
            expiryDate:   v.tecnomecanica_expiry_date,
            daysLeft,
          })
          const subject = daysLeft <= 0
            ? `⚠️ Tecnomecánica vencida — ${v.plate?.toUpperCase()}`
            : `⏰ Tecnomecánica vence en ${daysLeft} días — ${v.plate?.toUpperCase()}`
          await sendEmail(customer.email, subject, html)
          tecnoSent++
        } catch (err) {
          errors.push(`Tecno ${v.plate} → ${customer.email}: ${err}`)
        }
      }
    }
  }

  console.log(`vehicle-doc-alerts: soat=${soatSent} tecno=${tecnoSent} errors=${errors.length}`)
  if (errors.length) console.error('Errors:', errors)

  return new Response(
    JSON.stringify({ ok: true, soatSent, tecnoSent, errors }),
    { headers: { 'Content-Type': 'application/json' } }
  )
})
