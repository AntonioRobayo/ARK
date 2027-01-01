'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { getSiteUrl } from '@/lib/siteUrl'
import { requirePlatformAdmin } from '@/lib/superadmin-guard'

function toSlug(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export async function createTenantAndInvite(formData: FormData) {
  await requirePlatformAdmin()
  const supabase = await createClient()
  const adminClient = createAdminClient()

  const workshopName       = formData.get('workshop_name') as string
  const planId             = formData.get('plan_id') as string
  const countryCode        = (formData.get('country_code') as string) || 'CO'
  const currencyCode       = (formData.get('currency_code') as string) || 'COP'
  const timezone           = (formData.get('timezone') as string) || 'America/Bogota'
  const contractedUsers    = Number(formData.get('contracted_users') || 1)
  const contractedBranches = Number(formData.get('contracted_branches') || 1)
  const adminEmail         = formData.get('admin_email') as string
  const adminFirstName     = (formData.get('admin_first_name') as string) || undefined
  const adminRole          = (['owner', 'shop_manager'].includes(formData.get('admin_role') as string)
    ? formData.get('admin_role') as string : 'owner')
  const planExpiresAt      = (formData.get('plan_expires_at') as string) || null

  // Obtener el slug del plan seleccionado
  const { data: planData } = await supabase
    .from('license_plan')
    .select('slug')
    .eq('id', planId)
    .single()

  // 1. Crear el tenant en la BD
  const { data: tenantData, error: tenantError } = await supabase.rpc('superadmin_create_tenant', {
    p_tenant_name:   workshopName,
    p_tenant_slug:   toSlug(workshopName),
    p_plan:          planData?.slug ?? 'starter',
    p_country_code:  countryCode,
    p_currency_code: currencyCode,
    p_timezone:      timezone,
  })

  if (tenantError) {
    const friendly = tenantError.message.includes('tenants_slug_key')
      ? `Ya existe un taller con el nombre "${workshopName}". Usa un nombre diferente.`
      : tenantError.message
    redirect(`/superadmin/tenants/new?error=${encodeURIComponent(friendly)}`)
  }

  const tenantId = (tenantData as { tenant_id: string }).tenant_id

  // Actualizar plan_id, contracted_users y contracted_branches
  await adminClient.from('tenants').update({
    plan_id: planId,
    contracted_users: contractedUsers,
    contracted_branches: contractedBranches,
    plan_expires_at: planExpiresAt || null,
  }).eq('id', tenantId)

  // 2. Invitar al admin por email usando service role
  // redirectTo must go through /auth/callback so the PKCE code is exchanged before reaching /onboarding
  const onboardingNext = encodeURIComponent(`/onboarding?tenant_id=${tenantId}`)
  const { error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(adminEmail, {
    redirectTo: `${getSiteUrl()}/auth/callback?next=${onboardingNext}`,
    data: { tenant_id: tenantId, role: adminRole, ...(adminFirstName ? { first_name: adminFirstName } : {}) },
  })

  if (inviteError) {
    redirect(`/superadmin/tenants/new?error=${encodeURIComponent(inviteError.message)}`)
  }

  // Log creation (best-effort, non-blocking)
  try {
    await adminClient.from('tenant_audit_log').insert({
      tenant_id: tenantId,
      event: 'tenant_created',
      details: { admin_email: adminEmail, plan_id: planId },
      actor_id: null,
    })
  } catch { /* non-blocking */ }

  redirect(`/superadmin?success=Taller creado. Invitación enviada a ${adminEmail}`)
}
